// Local-only test login (never on Vercel): signs in as a named test identity
// so the account flow can be exercised without Google. Requires
// ALLOW_DEV_LOGIN=1 in web/.env.local.
import { handle, json, readJson, requireSameOrigin, HttpError } from '../../server/http.js'
import { appWalletFor, userIdFor } from '../../server/keys.js'
import { provisionAccount } from '../../server/provision.js'
import { createSessionCookie } from '../../server/session.js'

export const POST = handle(async (req) => {
  if (process.env.ALLOW_DEV_LOGIN !== '1' || process.env.VERCEL) throw new HttpError(404, 'Not found.')
  requireSameOrigin(req)
  const { name } = await readJson<{ name?: string }>(req)
  const handle_ = (name ?? 'tester').replace(/[^a-z0-9-]/gi, '').slice(0, 24) || 'tester'
  const uid = userIdFor('dev', handle_)
  const app = appWalletFor(uid)
  const p = await provisionAccount(uid, app)
  const cookie = await createSessionCookie({ provider: 'dev', uid: uid.toString('hex'), app: app.publicKey(), name: `Test ${handle_}`, email: `${handle_}@localhost`, picture: '' })
  return json({ ok: true, newAccount: p.created, granted: p.granted, appWallet: app.publicKey() }, { headers: { 'set-cookie': cookie } })
})
