// GET /api/markets: every market without rules text, newest first.
// Cached at the edge for 10 s and served stale for up to a minute while it
// refreshes, so visitors anywhere get it from a nearby location.
import { handle, json } from '../server/http.js'
import { listMarkets } from '../server/markets.js'

export const GET = handle(async () => {
  const markets = (await listMarkets()).reverse()
  return json(
    { markets, at: Date.now() },
    { headers: { 'cache-control': 'public, max-age=0, s-maxage=10, stale-while-revalidate=60' } },
  )
})
