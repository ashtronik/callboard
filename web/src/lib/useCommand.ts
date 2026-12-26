// Gives a typed command everything it needs to be answered: the matches, the
// player names, the markets and, only when it asks about them, what the person
// holds. Everything is read again for each command, so an answer is never about
// an old price or an old balance.
import { useCallback } from 'react'
import { asksAboutHoldings, command, priceReply, type Reply } from './assist'
import type { Choice, Load } from './ask'
import { loadMatch, loadNames, loadPlayers, loadPrice, type Answer, type Match, type Names } from './bets'
import { balanceOf, fetchMarkets, readPositions, type Market } from './chain'
import { loadHeld, loadRows, ownedOf, type Owned } from './held'
import { positionOf } from './recent'
import { freshList } from './useMatch'
import { useApp } from '../state'

/** The names change a few times a day. A list with a squad missing is asked for again sooner. */
const NAMES_FOR = 3 * 3600_000, NAMES_AGAIN = 60_000
let kept: { names: Names; at: number } | null = null
async function names(): Promise<Names | null> {
  if (!kept || Date.now() - kept.at > (kept.names.missing ? NAMES_AGAIN : NAMES_FOR)) {
    try { kept = { names: (await loadNames()).data, at: Date.now() } } catch { /* the last list is still right about most players */ }
  }
  return kept?.names ?? null
}

async function ownedBy(who: string, all: Promise<Market[] | null>): Promise<((now: number) => Owned[]) | null> {
  const markets = await all
  if (!markets) return null
  const maybe = markets.filter((m) => m.trades > 0 || m.creator === who)
  const [held, has] = await Promise.all([loadHeld(who), readPositions(maybe.map((m) => m.id), who)])
  const rows = await loadRows(held)
  const positions = maybe.flatMap((m) => { const h = has.get(m.id); return h && (h.yes > 0n || h.no > 0n) ? [positionOf(m, h, [])] : [] })
  return (now) => ownedOf(rows, positions, now)
}

const load: Load = {
  match: async (id) => (await loadMatch(id)).data,
  players: async (id) => {
    const { bets, pricesDown } = (await loadPlayers(id)).data
    // "Could not be read" must not sound like "nobody has a price".
    if (pricesDown && !bets.length) throw new Error('player prices could not be read')
    return bets
  },
  price: async (id, pick) => (await loadPrice(id, pick)).data,
}

export interface Said { reply: Reply; list: Answer<Match[]> | null }

export function useCommand(): { read: (text: string) => Promise<Said>; price: (bet: Choice) => Promise<Reply> } {
  const { markets: shown, address } = useApp()
  const read = useCallback(async (text: string): Promise<Said> => {
    const about = !!address && asksAboutHoldings(text)
    const all = shown ? Promise.resolve(shown) : fetchMarkets().catch(() => null)
    const [list, who, markets, balance, mine] = await Promise.all([
      freshList(), names(), all, about ? balanceOf(address).catch(() => null) : null, about ? ownedBy(address, all).catch(() => null) : null,
    ])
    const now = Date.now() + (list?.ahead ?? 0)
    const owned = mine && mine(now)
    return { list, reply: await command(text, { matches: list?.data ?? null, names: who, markets, owned, now, signedIn: !!address, balance }, load) }
  }, [shown, address])
  const price = useCallback((bet: Choice) => priceReply(bet, Date.now(), load), [])
  return { read, price }
}
