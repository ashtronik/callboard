// Runs a whitelisted contract call from the signed-in user's app wallet.
import { Buffer } from 'node:buffer'
import { handle, json, readJson, requireSameOrigin, HttpError } from '../server/http.js'
import { requireSession } from '../server/session.js'
import { appWalletFor } from '../server/keys.js'
import { runAction } from '../server/actions.js'
import { contractError } from '../server/chain.js'

export const POST = handle(async (req) => {
  requireSameOrigin(req)
  const s = await requireSession(req)
  const { action, args } = await readJson<{ action?: string; args?: Record<string, unknown> }>(req)
  if (!action) throw new HttpError(400, 'Missing action.')
  const app = appWalletFor(Buffer.from(s.uid, 'hex'))
  if (app.publicKey() !== s.app) throw new HttpError(401, 'Session no longer matches this account. Sign in again.')
  try {
    const r = await runAction(app, action, args ?? {})
    return json({ ok: true, result: r.result, hash: r.hash })
  } catch (e) {
    const code = contractError(e)
    if (code !== null) throw new HttpError(409, `Error(Contract, #${code})`, `contract_${code}`)
    throw e
  }
})
