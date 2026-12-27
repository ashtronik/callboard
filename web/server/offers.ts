// Which bets a match has right now, with their real prices. A market is only
// offered when its question and its address both name the same bet on the same
// match, it is still trading, and its price is tight.
import { group, GROUPS, label, marketFor, marketMatch, pickOf, question, readQuestion, yesOutcome, type Bet, type Group } from './bets.js'
import type { Match } from './match.js'
import { isFootball } from '../src/lib/liveRules.js'
import { coinstats, notThere, pairUp, type SidePrice } from './price.js'
import { remember } from './remember.js'

export interface Offer {
  pick: string
  group: Group
  label: string
  question: string
  yes: SidePrice
  no: SidePrice
}

interface Market {
  slug?: string
  question?: string
  outcomes?: string[]
  bestBid?: number | null
  bestAsk?: number | null
  endDate?: string
  active?: boolean
  closed?: boolean
  acceptingOrders?: boolean
}

/** A match can move by a couple of hours; a different match is further away. */
const SAME_MATCH = 3 * 3600
/** Most lines shown for one thing, such as total points: the closest calls. */
const MAX_LINES = 7

export function readOffer(m: Market, match: Match): { bet: Bet; offer: Offer } | null {
  if (!m.slug || !m.question || !m.active || m.closed || !m.acceptingOrders) return null
  if (!(Math.abs(Date.parse(m.endDate ?? '') / 1000 - match.kickoff) <= SAME_MATCH)) return null
  const bet = readQuestion(m.question, match)
  if (!bet || marketFor(bet, match) !== m.slug) return null
  if (typeof m.bestBid !== 'number' || typeof m.bestAsk !== 'number') return null
  // One order book serves both outcomes: buying one is selling the other.
  const other = { bestBid: 1 - m.bestAsk, bestAsk: 1 - m.bestBid }
  const price = pairUp(m.outcomes, yesOutcome(bet, match), { bestBid: m.bestBid, bestAsk: m.bestAsk }, other)
  return price && { bet, offer: { pick: pickOf(bet), group: group(bet), label: label(bet, match), question: question(bet, match), ...price } }
}

const evenness = (o: Offer) => Math.abs(Number(o.yes.buy + o.yes.sell) - 10_000)

/** Reads every offered bet out of a match's markets, in a fixed order. */
export function readOffers(markets: Market[], match: Match): Offer[] {
  const lines = new Map<string, Offer[]>()
  for (const m of markets) {
    const read = readOffer(m, match)
    if (!read) continue
    const family = read.offer.pick.replace(/-?\d+\.5$/, '')
    const list = lines.get(family) ?? []
    if (!list.some((o) => o.pick === read.offer.pick)) list.push(read.offer)
    lines.set(family, list)
  }
  const line = (o: Offer) => Number(/\d+\.5$/.exec(o.pick)?.[0] ?? 0)
  const place = (o: Offer) => GROUPS.indexOf(o.group) * 10 + Math.max(0, RESULT_ORDER.indexOf(o.pick))
  return [...lines.values()]
    .flatMap((list) => list.sort((a, b) => evenness(a) - evenness(b)).slice(0, MAX_LINES).sort((a, b) => line(a) - line(b)))
    .sort((a, b) => place(a) - place(b))
}
const RESULT_ORDER = ['home', 'draw', 'away']

/** Prices of matches days away hardly move, so they are read less often. */
const keepFor = (m: Match) => (m.kickoff - Date.now() / 1000 < 24 * 3600 ? 30_000 : 180_000)

const none = (e: unknown): [] => {
  if (notThere(e)) return []
  throw e
}

/** Empty when a match has no markets yet; an error only when they could not be read. */
const list = (event: string, ms: number) => remember(`event:${event}`, ms, () =>
  coinstats<{ data?: { markets?: Market[] } }>(`events/${event}`, true).then((a) => a.data?.markets ?? [], none))

/** Winner bets only, for the list of matches. */
export async function fetchMainOffers(match: Match): Promise<Offer[]> {
  const at = marketMatch(match)
  if (!at) return []
  if (isFootball(match.league)) return readOffers(await list(at, keepFor(match)), match)
  // A basketball match has hundreds of markets; its winner is one small answer.
  return readOffers(await remember(`market:${at}`, keepFor(match), () =>
    coinstats<{ data?: Market }>(`markets/${at}`, true).then((a) => (a.data ? [a.data] : []), none)), match)
}

/** Everything offered on one match. */
export async function fetchOffers(match: Match): Promise<Offer[]> {
  const at = marketMatch(match)
  if (!at) return []
  const events = isFootball(match.league) ? [at, `${at}-more-markets`, `${at}-total-corners`, `${at}-halftime-result`] : [at]
  const found = await Promise.allSettled(events.map((e) => list(e, 30_000)))
  if (found[0].status === 'rejected') throw found[0].reason
  for (const f of found) if (f.status === 'rejected') console.error('some bets missing', at, f.reason)
  return readOffers(found.flatMap((f) => (f.status === 'fulfilled' ? f.value : [])), match)
}
