import { handle, json, requireSameOrigin } from '../../server/http'
import { clearSessionCookie } from '../../server/session'

export const POST = handle(async (req) => {
  requireSameOrigin(req)
  return json({ ok: true }, { headers: { 'set-cookie': clearSessionCookie() } })
})
