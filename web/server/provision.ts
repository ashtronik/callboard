// One-time account setup: registry record, funded app wallet, 1,000 tUSD.
//
// Order matters so a user can never be paid twice:
// 1. `register` fails if the user exists, so only one setup can start.
// 2. `mark_granted` fails if already granted; it is written BEFORE the mint,
//    so two racing requests cannot both mint. If the mint then fails, the
//    user keeps a 0 balance and can use the faucet; we never double-pay.
import type { Keypair } from '@stellar/stellar-sdk'
import { STARTING_BALANCE } from './env'
import { accountExists, accountsAs, contractError, fundWithFriendbot, sendTx, tusdAs } from './chain'
import { adminKeypair } from './keys'

const ALREADY_REGISTERED = 1
const ALREADY_GRANTED = 3

export interface Provisioned {
  created: boolean
  granted: boolean
}

export async function provisionAccount(userId: Buffer, app: Keypair): Promise<Provisioned> {
  const admin = adminKeypair()
  const accounts = accountsAs(admin)
  let created = false

  // The app wallet needs a testnet account to sign its own transactions.
  if (!(await accountExists(app.publicKey()))) await fundWithFriendbot(app.publicKey())

  const has = (await accounts.has_user({ user: userId })).result
  if (!has) {
    try {
      await sendTx(() => accounts.register({ user: userId, app_wallet: app.publicKey() }))
      created = true
    } catch (e) {
      if (contractError(e) !== ALREADY_REGISTERED) throw e
    }
  }

  const record = (await accounts.user({ user: userId })).result
  if (record.granted) return { created, granted: false }

  try {
    await sendTx(() => accounts.mark_granted({ user: userId }))
  } catch (e) {
    if (contractError(e) === ALREADY_GRANTED) return { created, granted: false }
    throw e
  }
  for (let i = 0; i < 3; i++) {
    try {
      await sendTx(() => tusdAs(admin).mint({ to: app.publicKey(), amount: STARTING_BALANCE }))
      return { created, granted: true }
    } catch (e) {
      console.error('starting balance mint failed', e)
    }
  }
  return { created, granted: false }
}
