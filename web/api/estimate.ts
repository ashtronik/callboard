// GET /api/estimate?id=N: Callboard's estimate for a market and the evidence
// behind it (see server/estimate.ts). Cached at the edge for 30 minutes.
import { HttpError, handle, json } from '../server/http.js'
import { callboardReader } from '../server/chain.js'
import { estimateFor } from '../server/estimate.js'

export const GET = handle(async (req) => {
  // One spelling per market, or a made-up one would get past the shared answer.
  const raw = /^\?id=([1-9]\d{0,9})$/.exec(new URL(req.url).search)?.[1]
  if (!raw) throw new HttpError(400, 'id must be a market number.')
  const id = BigInt(raw)
  const cb = callboardReader()
  const count = (await cb.market_count()).result
  if (id < 1n || id > count) throw new HttpError(404, 'No such market.')
  const m = (await cb.get_market({ id })).result
  return json(await estimateFor(m), { headers: { 'cache-control': 'public, max-age=0, s-maxage=1800, stale-while-revalidate=3600' } })
})
