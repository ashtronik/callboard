import { handle, json, requireSameOrigin } from '../../server/http.js'
import { clearSessionCookie } from '../../server/session.js'

export const POST = handle(async (req) => {
  requireSameOrigin(req)
  return json({ ok: true }, { headers: { 'set-cookie': clearSessionCookie() } })
})
