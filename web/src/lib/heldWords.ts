// How a held bet is told in words and numbers, for the match page and the
// portfolio.
import { decidedText, whyNot } from './betCard'
import { moneyFor, type BetState } from './bets'
import { tusdDown } from './format'
import { titleOf, type HeldRow } from './held'

export interface HeldLine {
  yes: boolean
  title: string
  /** The main line: what it is worth, or how it ended. */
  main: string
  /** Up or down against what was paid, in tUSD units. Null when that can't be said. */
  change: bigint | null
  sub: string
  /** Can be sold now. */
  sell: boolean
  /** While the bet runs: the shares of this side, what one sells for now, what they cost and what they are worth. */
  now: { shares: bigint; price: bigint | null; cost: bigint; worth: bigint | null } | null
}

/** "2:19 AM", or with its day when that is not today. */
export function clockTime(sec: number, now: number, timeZone?: string): string {
  const d = new Date(sec * 1000), day = (x: Date) => x.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone })
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone })
  return day(d) === day(new Date(now)) ? time : `${day(d)}, ${time}`
}

const money = (units: bigint) => `${tusdDown(units)} tUSD`
const shares = (n: bigint) => `${tusdDown(n)} ${n === 10_000_000n ? 'share' : 'shares'}`

/** Why it can't be sold at the moment, short enough for a list. */
const WAITING: Partial<Record<BetState, string>> = {
  closed: 'Closed until the result.', closing: 'Closed until the result.', paused: 'Paused for a moment.',
  unpriced: 'No price to sell at right now.', unreadable: "Prices can't be read right now.",
}

/** One line per side while a bet runs, one for the whole bet once it has a result. */
export function linesOf(row: HeldRow, now: number, timeZone?: string): HeldLine[] {
  const { held, match, state, why, worth, profit, paidAfter } = row, h = held.holding
  const sides = ([true, false] as const).filter((yes) => (yes ? h.yes : h.no) > 0n)
  const name = (yes: boolean) => titleOf(held.question, match, held.pick, yes)
  // Someone with both sides reads one result, so it is named after the bet itself.
  const whole = sides.length === 1 ? sides[0] : true
  const decided = held.status === 'Yes' || held.status === 'No' ? `${decidedText(match, held.pick, held.status)}.` : ''
  const one = (main: string, sub: string, change: bigint | null = profit): HeldLine[] => [{ yes: whole, title: name(whole), main, change, sub, sell: false, now: null }]

  if (state === 'open' || state === 'stuck' || state === 'waiting') {
    const price = match?.bets.find((b) => b.pick === held.pick)?.price
    return sides.map((yes) => {
      const n = yes ? h.yes : h.no, cost = yes ? h.cost_yes : h.cost_no
      const value = worth !== null && price ? moneyFor(n, yes ? price.yes.sell : price.no.sell) : null
      const pays = `Pays ${money(n)} if right.`
      const line = { yes, title: name(yes), change: value === null ? null : value - cost, sell: state === 'open' && value !== null,
        now: { shares: n, price: value !== null && price ? (yes ? price.yes.sell : price.no.sell) : null, cost, worth: value } }
      if (state === 'waiting') {
        return why === 'off' && match ? { ...line, main: `${money(cost)} goes back`, sub: whyNot('off', match)! } : { ...line, main: 'Checking the result', sub: pays }
      }
      const main = value === null ? shares(n) : `Worth ${money(value)}`
      return { ...line, main, sub: [value === null ? '' : `${shares(n)}.`, pays, state === 'stuck' && why ? WAITING[why] ?? '' : value === null ? 'Getting the price.' : ''].filter(Boolean).join(' ') }
    })
  }
  if (state === 'called') {
    const until = paidAfter === null ? '' : ` ${clockTime(Number(paidAfter), now, timeZone)}`
    if (held.status === 'Void') return one(`${money(worth ?? 0n)} goes back`, `Called off. Paid by itself after${until}.`, null)
    return worth ? one(`Won ${money(worth)}`, `${decided} Paid by itself after${until}.`, null) : one('Lost', `${decided} A correction is possible until${until}.`, null)
  }
  if (state === 'won') return one(`Won ${money(worth ?? 0n)}`, `${decided} Paid.`)
  if (state === 'refunded') return one(`${money(worth ?? 0n)} came back`, 'Called off, so the money went back.')
  if (state === 'lost') return one('Lost', decided)
  return one(`Sold for ${money(h.received)}`, `You put in ${money(h.spent)}.`)
}
