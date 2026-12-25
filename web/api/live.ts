// POST /api/live: buy or sell one live bet at the real price right now.
// Signed in: placed from the person's app wallet. Otherwise `who` is a wallet
// address, and the signed price goes back for that wallet to submit itself.
import { Buffer } from 'node:buffer'
import { handle, HttpError, json, readJson, requireSameOrigin } from '../server/http.js'
import { appWalletFor } from '../server/keys.js'
import { quoteFor, trade, type TradeRequest } from '../server/live.js'
import { getSession } from '../server/session.js'

const MAX_QTY = 10n ** 15n

function whole(v: unknown, name: string, max: bigint): bigint {
  if (typeof v !== 'string' || !/^\d{1,19}$/.test(v) || BigInt(v) < 1n || BigInt(v) > max) throw new HttpError(400, `${name} is invalid.`)
  return BigInt(v)
}

function readTrade(b: Record<string, unknown>): TradeRequest {
  if (b.action !== 'buy' && b.action !== 'sell') throw new HttpError(400, 'action must be buy or sell.')
  if (typeof b.yes !== 'boolean') throw new HttpError(400, 'yes must be true or false.')
  if (typeof b.request !== 'string' || !/^[\w-]{8,64}$/.test(b.request)) throw new HttpError(400, 'request is invalid.')
  return {
    bet: whole(b.bet, 'bet', 10n ** 12n),
    buy: b.action === 'buy',
    yes: b.yes,
    qty: whole(b.qty, 'qty', MAX_QTY),
    seen: whole(b.seen, 'seen', 9_900n),
    request: b.request,
  }
}

export const POST = handle(async (req) => {
  requireSameOrigin(req)
  const body = await readJson<Record<string, unknown>>(req)
  const t = readTrade(body ?? {})
  if (typeof body.who === 'string') {
    const { quote, sig } = await quoteFor(body.who, t)
    return json({ ok: true, quote, sig: sig.toString('hex') })
  }
  const s = await getSession(req)
  if (!s) throw new HttpError(401, 'Sign in to continue.', 'signed_out')
  const app = appWalletFor(Buffer.from(s.uid, 'hex'))
  if (app.publicKey() !== s.app) throw new HttpError(401, 'Session no longer matches this account. Sign in again.')
  return json({ ok: true, ...(await trade(app, t)) })
})
