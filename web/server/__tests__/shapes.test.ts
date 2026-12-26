// The pages describe the answers of /api/live in their own file, so the
// browser never loads server code. This fails to compile if the two drift.
import { expect, it } from 'vitest'
import { FEE, readBet, readMatch, type Bet, type Match, type Sent } from '../../src/lib/bets'
import { json } from '../http.js'
import type { ListedBet, ListedMatch } from '../list.js'

const team = (name: string) => ({ id: '1', name, short: name, letters: 'ABC', logo: '', color: '#d71920', score: 0 })
const bet: ListedBet = {
  pick: 'home', group: 'Result', label: 'Knicks to win', question: 'Knicks to beat Spurs', id: 12n, status: 'open',
  shares: { yes: 264_864_864n, no: 0n }, price: { yes: { buy: 5_133n, sell: 4_900n }, no: { buy: 5_100n, sell: 4_867n } },
  player: { id: '7', name: 'Bukayo Saka', team: 'home', shirt: '7', photo: '' }, books: 9,
}
const match: ListedMatch = {
  id: 'NBA:1', league: 'NBA', eventId: '1', home: team('Knicks'), away: team('Spurs'), kickoff: 1_800_000_000,
  state: 'pre', finished: false, closing: false, detail: '', reds: 0, corners: 0, bets: [bet, { ...bet, pick: 'away', id: null, price: null }], pricesDown: false,
}

it('gives the pages exactly what the server listed, after the trip as text', async () => {
  const sent: Sent<Match> = (await json({ match }).json()).match
  const shown: Match = readMatch(sent)
  expect(shown).toEqual(match)
})

it('has the same fields on both sides', () => {
  // Both lines must type-check: nothing missing, nothing extra, no wider value.
  const forPage = (b: Sent<ListedBet>): Bet => readBet(b)
  const forServer = (b: Bet): Omit<ListedBet, 'group'> => b
  expect([forPage, forServer]).toHaveLength(2)
  expect(FEE).toBe(200n)
})
