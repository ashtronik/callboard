// What a new market must have before it is sent. The contract has the last
// word; these checks say what is wrong in plain words, next to the right field.
import type { Kind } from './chain'
import { toUnits, tusdDown } from './format'

export const FEEDS = ['BTC', 'ETH', 'XLM', 'USDC'] as const
export const MIN_SEED = 100
const LONGEST = 366 * 86_400
/** The contract counts bytes: an accent or a curly quote takes two or three. */
const bytes = (s: string) => new TextEncoder().encode(s).length

export interface Draft {
  question: string
  category: string
  /** As a datetime-local field gives it, in the person's own time zone. */
  close: string
  type: 'event' | 'price'
  rules: string
  source: string
  feed: (typeof FEEDS)[number]
  strike: string
  above: boolean
  seed: string
  /** Opening chance of Yes, 5 to 95. */
  odds: number
}
export type Field = 'question' | 'close' | 'strike' | 'rules' | 'source' | 'seed'
export interface Fault { at: Field; text: string; /** More test money would fix it. */ short?: boolean }

/** Digits and one dot, as somebody types it. A comma goes: 100,000 is a hundred thousand. */
export const amountTyped = (s: string) => {
  const [whole, ...rest] = s.replace(/[^0-9.]/g, '').split('.')
  return rest.length ? `${whole}.${rest.join('')}` : whole
}
const units = (s: string) => (/^\d*\.?\d*$/.test(s) && /\d/.test(s) ? toUnits(s) : 0n)
export const closeSec = (close: string) => Math.floor(new Date(close).getTime() / 1000)
/** Reflector prices have 14 decimals; six typed ones are kept. */
const strikeUnits = (s: string) => BigInt(Math.round((Number(s) || 0) * 1e6)) * 100_000_000n

const rulesOf = (d: Draft) => d.rules.trim() || (d.type === 'price'
  ? `Resolves YES if the Reflector ${d.feed}/USD price at the close time is ${d.above ? 'above' : 'below'} $${Number(d.strike).toLocaleString('en-US', { maximumFractionDigits: 6 })}, cross-checked with RedStone. If no fresh price is available within 12 hours of close, the market resolves Invalid.`
  : '')

/** Everything wrong with a draft, in the order of the form. */
export function faultsOf(d: Draft, balance: bigint | null, now: number): Fault[] {
  const out: Fault[] = [], add = (at: Field, text: string, short?: boolean) => out.push({ at, text, ...(short && { short }) })
  const close = closeSec(d.close), seed = units(d.seed), q = d.question.trim(), rules = rulesOf(d)
  if (q.length < 8) add('question', 'Write the question in full, like “Will Arsenal beat Chelsea?”')
  else if (bytes(q) > 200) add('question', 'The question is a little too long. Make it shorter.')
  if (Number.isNaN(close)) add('close', 'Choose the day and time trading closes.')
  else if (close < now / 1000 + 600) add('close', 'The close time must be at least 10 minutes from now.')
  else if (close > now / 1000 + LONGEST) add('close', 'The close time must be within one year.')
  if (d.type === 'price' && (strikeUnits(d.strike) <= 0n || Number(d.strike) > 1e9)) add('strike', 'Enter the price to compare with, in US dollars.')
  if (d.type === 'event' && rules.length < 20) add('rules', 'Say exactly how Yes and No are decided, so nobody can argue later.')
  else if (bytes(rules) > 1200) add('rules', 'The rules are a little too long. Make them shorter.')
  if (bytes(d.source.trim()) > 300) add('source', 'The link is too long.')
  if (seed < toUnits(MIN_SEED)) add('seed', `Seed liquidity must be at least ${MIN_SEED} tUSD.`)
  else if (balance !== null && seed > balance) add('seed', `You have ${tusdDown(balance)} tUSD, less than this seed.`, true)
  return out
}

/** What goes to the contract. Only for a draft without faults. */
export function marketArgs(d: Draft) {
  const kind: Kind = d.type === 'price'
    ? { tag: 'Price', values: [{ asset: d.feed, strike: strikeUnits(d.strike), above: d.above }] }
    : { tag: 'Event', values: undefined }
  return {
    question: d.question.trim(), category: d.category, rules: rulesOf(d), source: d.source.trim(),
    close_time: BigInt(closeSec(d.close)), kind, seed: units(d.seed), yes_bps: BigInt(d.odds * 100),
  }
}
