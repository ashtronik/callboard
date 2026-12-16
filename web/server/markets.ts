// Compact market list for the app's first paint. Rules and source text are
// left out (they are only needed on a market's own page), which cuts the
// payload by ~4x; the response is cached briefly at Vercel's edge.
import type { Market } from '../src/contracts/callboard.js'
import { callboardReader } from './chain.js'

export async function listMarkets(): Promise<Market[]> {
  const cb = callboardReader()
  const count = Number((await cb.market_count()).result)
  const pages: Promise<Market[]>[] = []
  for (let start = 1; start <= count; start += 50) {
    pages.push(cb.markets({ start: BigInt(start), limit: 50 }).then((t) => t.result))
  }
  return (await Promise.all(pages)).flat().map((m) => ({ ...m, rules: '', source: '' }))
}
