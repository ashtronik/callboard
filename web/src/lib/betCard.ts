// What the buy card says and allows, kept apart from the drawing so every
// case can be tested: the amount, the price, and why a bet can't be placed.
import { isPlayerBet, moneyFor, phaseOf, sharesFor, type Bet, type BetState, type Match } from './bets'
import { tusdDown, UNIT } from './format'
import { OPEN_IN_PLAY, worstPrice } from './liveRules'

/** The contract refuses more than this in one bet. */
export const MOST = 100n * UNIT
/** One hundredth, the smallest amount the page can show. */
const LEAST = UNIT / 100n

/** Hundredths of a cent as "51.33¢", without zeros nobody needs. */
export const priceText = (price: bigint) => `${Number(price) / 100}¢`
/** Whole cents, for lists. */
export const priceShort = (price: bigint) => `${Math.round(Number(price) / 100)}¢`

export type Amount =
  | { ok: true; units: bigint }
  /** `why` is null while the box is empty: nothing is wrong yet. */
  | { ok: false; why: string | null; short?: boolean }

/** Reads what was typed. `have` is the tUSD or the shares somebody has, null when unknown. */
export function readAmount(text: string, buy: boolean, have: bigint | null): Amount {
  const typed = text.trim()
  if (!typed) return { ok: false, why: null }
  if (!/^(\d+\.?\d*|\.\d+)$/.test(typed)) return { ok: false, why: 'Use numbers only, like 25 or 12.50.' }
  const [whole, part = ''] = typed.split('.')
  const units = BigInt(whole || '0') * UNIT + BigInt(part.padEnd(7, '0').slice(0, 7))
  if (units < LEAST) return { ok: false, why: `The least you can ${buy ? 'bet is 0.01 tUSD' : 'sell is 0.01 shares'}.` }
  if (buy && units > MOST) return { ok: false, why: 'The most you can bet at once is 100 tUSD.' }
  if (have !== null && units > have) return { ok: false, short: true, why: buy ? `You have ${tusdDown(have)} tUSD.` : `You have ${tusdDown(have)} shares to sell.` }
  return { ok: true, units }
}

export interface Deal {
  /** Shares when buying, tUSD when selling, at the price shown. */
  get: bigint
  /** The same at the worst price the server may give. */
  least: bigint
}
export function dealOf(units: bigint, buy: boolean, price: bigint, live: boolean): Deal {
  const at = (p: bigint) => (buy ? sharesFor(units, p) : moneyFor(units, p))
  const least = at(worstPrice(buy, price, live)), get = at(price)
  return { get, least: least < get ? least : get }
}

/** "Decided: Yes", or the team when one bet covers both. */
export const decidedText = (m: Match | null, pick: string | null, result: 'Yes' | 'No') =>
  m?.league === 'NBA' && pick === 'home' ? `${result === 'Yes' ? m.home.short : m.away.short} won` : `Decided: ${result}`

/** Why a bet can't be bought or sold right now. Null means it can. */
export function whyNot(state: BetState, m: Match, pick: string | null = null): string | null {
  switch (state) {
    case 'open': return null
    case 'updating': return 'Prices are updating. This takes a few seconds.'
    case 'paused': return 'This bet is paused for a moment.'
    case 'unpriced': return "There is no real price for this bet right now, so we don't offer it."
    case 'unreadable': return "Prices can't be read right now. We keep trying."
    case 'closed': return OPEN_IN_PLAY[m.league] ? `Player bets close when the ${m.league === 'NBA' ? 'game' : 'match'} starts.` : 'Football bets close at kick-off. The result is paid by itself.'
    case 'closing': return 'Bets close for the last 5 minutes of a basketball game. The result is paid by itself.'
    case 'waiting': return `The ${m.league === 'NBA' ? 'game' : 'match'} is over. The result is being checked and is paid by itself.`
    case 'off': return `This ${m.league === 'NBA' ? 'game' : 'match'} was called off. The money goes back by itself.`
    case 'Void': return 'Called off. The money goes back by itself.'
    default: return `${decidedText(m, pick, state)}.`
  }
}

/** One or two words for a button's place in a list. */
export const SHORT_STATE: Record<BetState, string> = {
  open: '', updating: 'Updating', paused: 'Paused', unpriced: 'No price', unreadable: 'No price', closed: 'Closed', closing: 'Closed',
  waiting: 'Checking result', off: 'Called off', Yes: 'Decided: Yes', No: 'Decided: No', Void: 'Refunded',
}

/** The names of the two sides. One basketball bet covers both teams. */
export const sideNames = (m: Match, b: Pick<Bet, 'pick'>): [yes: string, no: string] =>
  m.league === 'NBA' && b.pick === 'home' ? [m.home.short, m.away.short] : ['Yes', 'No']

/** During a match a price could be held back while watching, so only our own accounts can bet. */
export const accountOnly = (m: Match, b: Pick<Bet, 'pick'>, now: number) => phaseOf(m, now) === 'live' && !isPlayerBet(b)

/** A change people should be told about: at least one cent. */
export function moved(from: bigint, to: bigint, buy: boolean): { text: string; worse: boolean } | null {
  const by = to > from ? to - from : from - to
  if (by < 100n) return null
  return { text: `The price moved from ${priceText(from)} to ${priceText(to)}.`, worse: buy ? to > from : to < from }
}

/** Said while a bet is on its way. */
export const waitingText = (seconds: number, buy: boolean) =>
  seconds < 40
    ? `This usually takes 5 to 40 seconds. You can close this: a message tells you when your ${buy ? 'bet' : 'sale'} is done.`
    : 'Stellar is slow right now. We keep checking, for up to 2 minutes. Please don\'t place it again.'
