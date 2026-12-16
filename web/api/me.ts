// The signed-in account: profile from the session, wallets from the registry.
import { Buffer } from 'node:buffer'
import { handle, json } from '../server/http'
import { getSession } from '../server/session'
import { accountsAs } from '../server/chain'
import { adminKeypair } from '../server/keys'

export const GET = handle(async (req) => {
  const s = await getSession(req)
  if (!s) return json({ signedIn: false })
  const record = (await accountsAs(adminKeypair()).user({ user: Buffer.from(s.uid, 'hex') })).result
  return json({
    signedIn: true,
    user: { id: s.uid.slice(0, 12), name: s.name, email: s.email, picture: s.picture, provider: s.provider ?? 'google' },
    appWallet: record.app_wallet,
    granted: record.granted,
    createdAt: Number(record.created_at),
    externalWallets: record.wallets,
  })
})
