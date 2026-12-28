// Real prices for match bets, from the prediction markets CoinStats carries
// (https://coinstats.app/api-docs). A price is only used when it is fresh,
// tight and clearly about the right outcome; otherwise the bet is not offered.
import { sameTeam } from '../../estimate/index.mjs'
import { HttpError } from './http.js'
import { forget, pacer, remember } from './remember.js'

/** What a person pays or gets per share, in hundredths of a cent (6,400 = 64¢). */
export interface SidePrice { buy: bigint; sell: bigint }
export interface BetPrice { yes: SidePrice; no: SidePrice; at: number }

const MAX_AGE = 60_000
const MAX_SPREAD = 0.05
const LOWEST = 0.02
const HIGHEST = 0.98
const TIMEOUT = 6_000
const CACHE_FOR = 10_000
const RETRY_AFTER = 1_000
const MAX_TRIES = 3

export const noPrice = () => new HttpError(503, 'No price right now. Try again in a moment.', 'no_price')

export interface Side { bestBid?: number; bestAsk?: number }
export interface Body {
  data?: { outcomes?: string[]; prices?: { yes?: Side; no?: Side }; lastUpdated?: string }
}

function side(s: Side | undefined): SidePrice | null {
  const bid = Number(s?.bestBid), ask = Number(s?.bestAsk)
  if (!(bid >= LOWEST && ask <= HIGHEST && bid < ask && ask - bid <= MAX_SPREAD + 1e-9)) return null
  // Rounded in the reserve's favour, by at most a hundredth of a cent.
  return { buy: BigInt(Math.ceil(ask * 10_000 - 1e-6)), sell: BigInt(Math.floor(bid * 10_000 + 1e-6)) }
}

/** Also true when there is no time on it at all. */
const tooOld = (body: Body, now = Date.now()) => !(now - Date.parse(body.data?.lastUpdated ?? '') <= MAX_AGE)

/**
 * Puts a market's two sides in our order. Its first outcome is not always the
 * one our bet calls "Yes", so the side is picked by name: "Over", or a team.
 */
export function pairUp(outcomes: string[] | undefined, yes: string, a: Side | undefined, b: Side | undefined): Omit<BetPrice, 'at'> | null {
  const named = (outcomes ?? []).map((o) => sameTeam(o, yes))
  if (named.length !== 2 || named[0] === named[1]) return null
  const first = side(a), second = side(b)
  if (!first || !second) return null
  // Buying both sides must never cost less than the 1 tUSD one of them pays.
  if (first.buy + second.buy < 10_000n) return null
  return named[0] ? { yes: first, no: second } : { yes: second, no: first }
}

/** Reads the live price of a bet whose "Yes" is the outcome named `yes`. */
export function readPrice(body: Body, yes: string, now = Date.now()): BetPrice | null {
  const d = body.data
  if (!d || tooOld(body, now)) return null
  const pair = pairUp(d.outcomes, yes, d.prices?.yes, d.prices?.no)
  return pair && { ...pair, at: Date.parse(d.lastUpdated ?? '') }
}

/** A live price must hold for this much money, not just for a tiny order. */
const DEPTH = 100

interface Level { price?: number; size?: number }
interface Book { bids?: Level[]; asks?: Level[] }
export interface BookBody {
  data?: { outcomes?: string[]; books?: { yes?: Book; no?: Book }; fetchedAt?: string }
}

/** The last price needed to trade DEPTH dollars, or nothing if there isn't that much. */
function reach(levels: Level[] | undefined, cheapestFirst: boolean): number | undefined {
  const sorted = (levels ?? []).map((l) => ({ price: Number(l.price), size: Number(l.size) }))
    .sort((a, b) => (cheapestFirst ? a.price - b.price : b.price - a.price))
  let money = 0
  for (const l of sorted) if ((money += l.price * l.size) >= DEPTH) return l.price
  return undefined
}

/** Reads a price for a bet during play out of a full order book. */
export function readBook(body: BookBody, yes: string): BetPrice | null {
  const d = body.data
  const sides = (b: Book | undefined): Side => ({ bestBid: reach(b?.bids, false), bestAsk: reach(b?.asks, true) })
  const pair = pairUp(d?.outcomes, yes, sides(d?.books?.yes), sides(d?.books?.no))
  return pair && { ...pair, at: Date.parse(d?.fetchedAt ?? '') }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * CoinStats refuses the 31st call in a second (measured Dec 25, 2026). Lists
 * take turns below that, so there is always room for the price of a trade.
 */
const listTurn = pacer(18)

/** The market is not there (yet), which is an answer, not a failure. */
export const notThere = (e: unknown) => e instanceof Error && e.message === 'coinstats 404'

export async function coinstats<T>(path: string, list = false): Promise<T> {
  for (let tries = 0; ; tries++) {
    if (list) await listTurn()
    const res = await fetch(`https://api.coinstats.app/v1/prediction/${path}`, {
      headers: { 'X-API-KEY': process.env.COINSTATS_API_KEY ?? '' },
      signal: AbortSignal.timeout(TIMEOUT),
    })
    if (res.ok) return (await res.json()) as T
    if (res.status !== 429 || tries === 2) throw new Error(`coinstats ${res.status}`)
    await wait(1_000)
  }
}

/**
 * CoinStats refreshes a market when someone asks for it, so after a quiet
 * spell the first answer is old and a fresh one follows a moment later.
 * `within`: ask again for a price newer than this, but settle for one that is
 * still allowed if none comes.
 */
export async function fetchPrice(slug: string, yes: string, within = MAX_AGE): Promise<BetPrice> {
  const key = `price:${slug}`
  for (let tries = 0; ; tries++) {
    let body: Body
    try {
      body = await remember(key, CACHE_FOR, () => coinstats<Body>(`markets/${encodeURIComponent(slug)}/prices`))
    } catch (e) {
      console.error('price source failed', slug, e)
      throw noPrice()
    }
    const price = readPrice(body, yes)
    if (price && (Date.now() - price.at <= within || tries === MAX_TRIES)) return price
    if (!price && (!tooOld(body) || tries === MAX_TRIES)) {
      console.error('price refused', slug, JSON.stringify(body.data))
      throw noPrice()
    }
    forget(key)
    await wait(RETRY_AFTER)
  }
}

/** CoinStats keeps an answer for 30 s (measured Dec 25, 2026), then takes a new one when asked. */
export const KEPT_FOR = 30_000
const ASK_AGAIN = 600

/**
 * A price CoinStats took at `after` or later, for bets during play. It has two
 * answers for a market, each kept on its own. The second is only asked for when
 * the first was just renewed for somebody else, so that person's trade does not
 * make this one wait.
 */
export async function fetchPriceAfter(slug: string, yes: string, after: number): Promise<BetPrice> {
  const at = `markets/${encodeURIComponent(slug)}`
  const until = after + KEPT_FOR + 3_000
  try {
    for (;;) {
      const book = await coinstats<BookBody>(`${at}/orderbook`)
      const taken = Date.parse(book.data?.fetchedAt ?? '')
      if (taken >= after) return usable(readBook(book, yes), slug)
      if (after - taken < KEPT_FOR) {
        const prices = await coinstats<Body>(`${at}/prices`)
        if (Date.parse(prices.data?.lastUpdated ?? '') >= after) return usable(readPrice(prices, yes), slug)
      }
      if (Date.now() >= until) throw new Error('no new price in time')
      await wait(ASK_AGAIN)
    }
  } catch (e) {
    if (e instanceof HttpError) throw e
    console.error('live price failed', slug, e)
    throw noPrice()
  }
}

function usable(price: BetPrice | null, slug: string): BetPrice {
  if (price) return price
  console.error('live price refused', slug)
  throw noPrice()
}
