// The signed-in account: profile from the session, wallets from the registry.
// A session whose account is not in the registry (e.g. after a registry
// upgrade) is ended, so the user signs in again and gets set up cleanly.
import { Buffer } from 'node:buffer'
import { handle, json } from '../server/http.js'
import { clearSessionCookie, getSession } from '../server/session.js'
import { accountsAs } from '../server/chain.js'
import { adminKeypair } from '../server/keys.js'

export const GET = handle(async (req) => {
  const s = await getSession(req)
  if (!s) return json({ signedIn: false })
  const accounts = accountsAs(adminKeypair())
  const user = Buffer.from(s.uid, 'hex')
  if (!(await accounts.has_user({ user })).result) {
    return json({ signedIn: false, reason: 'account_not_found' }, { headers: { 'set-cookie': clearSessionCookie() } })
  }
  const record = (await accounts.user({ user })).result
  return json({
    signedIn: true,
    user: { id: s.uid.slice(0, 12), name: s.name, email: s.email, picture: s.picture, provider: s.provider ?? 'google' },
    appWallet: record.app_wallet,
    granted: record.granted,
    createdAt: Number(record.created_at),
    externalWallets: record.wallets,
  })
})
