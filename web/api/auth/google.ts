// Sign in with Google: verify the ID token, find or create the account,
// provision the app wallet and the one-time 1,000 tUSD, start a session.
import { handle, json, readJson, requireSameOrigin, HttpError } from '../../server/http.js'
import { verifyGoogleIdToken } from '../../server/google.js'
import { appWalletFor, userIdFor } from '../../server/keys.js'
import { provisionAccount } from '../../server/provision.js'
import { createSessionCookie } from '../../server/session.js'

export const POST = handle(async (req) => {
  requireSameOrigin(req)
  const { credential } = await readJson<{ credential?: string }>(req)
  if (!credential) throw new HttpError(400, 'Missing Google credential.')
  const g = await verifyGoogleIdToken(credential)
  const uid = userIdFor('google', g.sub)
  const app = appWalletFor(uid)
  const p = await provisionAccount(uid, app)
  const cookie = await createSessionCookie({ provider: 'google', uid: uid.toString('hex'), app: app.publicKey(), name: g.name, email: g.email, picture: g.picture })
  return json(
    { ok: true, newAccount: p.created, granted: p.granted, appWallet: app.publicKey() },
    { headers: { 'set-cookie': cookie } },
  )
})
