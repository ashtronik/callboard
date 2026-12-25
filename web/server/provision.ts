// One-time account setup: registry record, funded app wallet, 1,000 tUSD.
//
// A user can never be paid twice:
// - `register(user, app, grant = true)` fails if the user exists, and it
//   marks the grant in the same transaction. Only the request whose
//   registration succeeded pays the starting balance.
// - Records registered without the grant (older setups) go through
//   `mark_granted`, which also fails if already granted, before paying.
// If the payment itself fails, the user keeps a 0 balance (and can use the
// faucet); we never pay twice to recover from it.
import type { Keypair } from '@stellar/stellar-sdk'
import { STARTING_BALANCE } from './env.js'
import { accountExists, accountsAs, contractError, fundWithFriendbot, tusdAs } from './chain.js'
import { adminKeypair } from './keys.js'
import { sendTx } from './send.js'

const ALREADY_REGISTERED = 1
const ALREADY_GRANTED = 3

export interface Provisioned {
  created: boolean
  granted: boolean
}

async function payStartingBalance(app: Keypair): Promise<boolean> {
  for (let i = 0; i < 3; i++) {
    try {
      await sendTx(() => tusdAs(adminKeypair()).mint({ to: app.publicKey(), amount: STARTING_BALANCE }))
      return true
    } catch (e) {
      console.error('starting balance payment failed', e)
    }
  }
  return false
}

export async function provisionAccount(userId: Buffer, app: Keypair): Promise<Provisioned> {
  const accounts = accountsAs(adminKeypair())
  // The app wallet needs a testnet account to sign its own trades. Fund it in
  // parallel with registration; it is independent of the registry.
  const funded = accountExists(app.publicKey()).then((ok) => (ok ? undefined : fundWithFriendbot(app.publicKey())))

  const has = (await accounts.has_user({ user: userId })).result
  if (!has) {
    let registered = false
    try {
      await sendTx(() => accounts.register({ user: userId, app_wallet: app.publicKey(), grant: true }))
      registered = true
    } catch (e) {
      if (contractError(e) !== ALREADY_REGISTERED) throw e
    }
    await funded
    if (registered) return { created: true, granted: await payStartingBalance(app) }
    return { created: false, granted: false }
  }

  await funded
  const record = (await accounts.user({ user: userId })).result
  if (record.granted) return { created: false, granted: false }
  try {
    await sendTx(() => accounts.mark_granted({ user: userId }))
  } catch (e) {
    if (contractError(e) === ALREADY_GRANTED) return { created: false, granted: false }
    throw e
  }
  return { created: false, granted: await payStartingBalance(app) }
}
