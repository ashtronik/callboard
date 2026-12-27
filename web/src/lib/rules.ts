// What a bet on a match counts, when it is paid, and where its price comes
// from, in plain words. The numbers must be the ones the server uses: the
// tests compare them.
import { isTwoWay } from './liveRules'
import { isPlayerBet, type Bet, type League } from './bets'

/** Minutes between calling a result and paying it. Longer for numbers that get corrected afterwards. */
export function paidAfter(pick: string): number {
  if (isPlayerBet({ pick })) return /-(goals|cards)-/.test(pick) ? 60 : 12 * 60
  return pick.includes('corners') ? 60 : 10
}
const wait = (minutes: number) => (minutes < 60 ? `${minutes} minutes` : minutes === 60 ? '1 hour' : `${minutes / 60} hours`)

const STATS: Record<string, string> = {
  goals: 'Own goals don’t count as a goal for the player.',
  shots: 'Shots on target count, as listed by ESPN.',
  assists: 'Assists count, as listed by ESPN.',
  cards: 'A yellow or a red card counts as booked.',
  points: 'Points count, as listed by ESPN.',
  rebounds: 'Rebounds at both ends count.',
  threes: 'Three-pointers that go in count.',
}

/** What is counted, and over which part of the match. */
function counts(pick: string, league: League): string {
  const time = isTwoWay(league) ? 'Overtime counts.' : 'Stoppage time counts.'
  const stat = /^player-\d+-([a-z]+)-/.exec(pick)?.[1]
  if (stat) return `${STATS[stat] ?? ''} ${time}`.trim()
  if (pick.includes('half')) return 'Only the first half counts, with its stoppage time.'
  if (pick.includes('corners')) return `Corners won in the whole match count. ${time}`
  return `The final score decides. ${time}`
}

export function rulesOf(bet: Pick<Bet, 'pick'>, league: League): string[] {
  const player = isPlayerBet(bet), what = isTwoWay(league) ? 'game' : 'match'
  return [
    counts(bet.pick, league),
    player ? 'The result is called when two of ESPN’s records of the match agree.' : 'The result is called when ESPN’s final numbers and the prediction market the price comes from agree.',
    `Winners are paid by themselves ${wait(paidAfter(bet.pick))} after that. There is nothing to claim.`,
    ...(league === 'NFL' && bet.pick === 'home' ? ['If the game ends level, everyone gets back what they paid.'] : []),
    ...(player ? ['If the player doesn’t play, everyone gets back what they paid.'] : []),
    `If there is no result 48 hours after the ${what} was due to start, everyone gets back what they paid.`,
  ]
}

/** Null when there is no price to explain. */
export function sourceText(bet: Bet): string | null {
  if (!bet.price) return null
  if (bet.books === 0) return 'Worked out from the real price for this player to score once.'
  if (bet.books !== undefined) return `The middle of ${bet.books === 1 ? 'one bookmaker’s price' : `${bet.books} bookmakers’ prices`}, with their profit taken out.`
  return 'The live price on prediction markets, where people trade real money on the same question. We only offer it while it is less than a minute old.'
}
