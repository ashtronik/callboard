// Real prices for match bets, from the prediction markets CoinStats carries
// (https://openapi.coinstats.app). A price is only used when it is fresh,
// tight and clearly about the right team; otherwise the bet is not offered.
import { sameTeam } from '../../estimate/index.mjs'
import { HttpError } from './http.js'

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

interface Side { bestBid?: number; bestAsk?: number }
interface Body {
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
 * Reads a price for "`team` wins". CoinStats' "yes" is simply the first team
 * listed, not the home team, so the side is always picked by name.
 */
export function readPrice(body: Body, team: string, now = Date.now()): BetPrice | null {
  const d = body.data
  const at = Date.parse(d?.lastUpdated ?? '')
  if (!d || tooOld(body, now)) return null
  const named = (d.outcomes ?? []).map((o) => sameTeam(o, team))
  if (named.length !== 2 || named[0] === named[1]) return null
  const first = side(d.prices?.yes), second = side(d.prices?.no)
  if (!first || !second) return null
  // Buying both sides must never cost less than the 1 tUSD one of them pays.
  if (first.buy + second.buy < 10_000n) return null
  return named[0] ? { yes: first, no: second, at } : { yes: second, no: first, at }
}

const cache = new Map<string, { at: number; body: Promise<Body> }>()

async function load(slug: string): Promise<Body> {
  const url = `https://api.coinstats.app/v1/prediction/markets/${encodeURIComponent(slug)}/prices`
  const res = await fetch(url, {
    headers: { 'X-API-KEY': process.env.COINSTATS_API_KEY ?? '' },
    signal: AbortSignal.timeout(TIMEOUT),
  })
  if (!res.ok) throw new Error(`coinstats ${res.status}`)
  return (await res.json()) as Body
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** One answer shared by everyone who asks within a few seconds. */
function shared(slug: string): Promise<Body> {
  const hit = cache.get(slug)
  if (hit && Date.now() - hit.at <= CACHE_FOR) return hit.body
  const body = load(slug)
  cache.set(slug, { at: Date.now(), body })
  body.catch(() => cache.delete(slug))
  return body
}

/**
 * CoinStats refreshes a market when someone asks for it, so after a quiet
 * spell the first answer is old and a fresh one follows a moment later.
 */
export async function fetchPrice(slug: string, team: string): Promise<BetPrice> {
  for (let tries = 0; ; tries++) {
    let body: Body
    try {
      body = await shared(slug)
    } catch (e) {
      console.error('price source failed', slug, e)
      throw noPrice()
    }
    const price = readPrice(body, team)
    if (price) return price
    if (!tooOld(body) || tries === MAX_TRIES) {
      console.error('price refused', slug, JSON.stringify(body.data))
      throw noPrice()
    }
    cache.delete(slug)
    await wait(RETRY_AFTER)
  }
}
