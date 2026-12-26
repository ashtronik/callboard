import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { pickOf, readPick, readQuestion, type MatchBet } from '../bets'
import { readMatch, type Event, type League, type Match } from '../match'
import { fromMarket, fromNumbers, readFinal, readHalf, type Final, type SettledMarket, type Summary } from '../results'

// Real answers for two finished matches, recorded Dec 25, 2026: Chelsea 0-2
// Aston Villa (0-2 at half-time, corners 8-0) and Hawks 129-102 Pistons.
interface Finished { league: League; event: Event; summary: Summary; markets: SettledMarket[] }
const [football, basketball] = JSON.parse(readFileSync(resolve(__dirname, 'fixtures/finished.json'), 'utf8')) as Finished[]
const matchOf = (g: Finished) => readMatch(g.league, g.event)!
const finalOf = (g: Finished, m = matchOf(g)): Final => {
  const f = readFinal(m, g.event)!
  return { ...f, half: readHalf(m, f.score, g.summary) }
}
const chelsea = matchOf(football), hawks = matchOf(basketball)
/** A copy of the recorded event with something changed. */
const changed = (g: Finished, change: (e: any) => void) => { const e = structuredClone(g.event); change(e); return e as Event }

describe('two sources that know nothing of each other', () => {
  it.each([['football', football, 50], ['basketball', basketball, 20]] as const)('agree on every %s bet we offer', (_n, game, least) => {
    const match = matchOf(game), final = finalOf(game)
    const compared: string[] = []
    for (const m of game.markets) {
      const bet = readQuestion(m.question ?? '', match)
      if (!bet || !readPick(pickOf(bet), match.league)) continue
      const market = fromMarket(bet, match, m)
      if (!market) continue // a market at another address, such as a second one for the same line
      expect(`${pickOf(bet)} ${fromNumbers(bet, final)}`).toBe(`${pickOf(bet)} ${market}`)
      compared.push(market)
    }
    expect(compared.length).toBeGreaterThanOrEqual(least)
    expect(new Set(compared)).toEqual(new Set(['Yes', 'No']))
  })
})

describe('reading the final numbers', () => {
  it('reads goals, corners and the first half', () =>
    expect(finalOf(football)).toEqual({ score: { home: 0, away: 2 }, corners: { home: 8, away: 0 }, half: { home: 0, away: 2 }, players: null }))

  it.each<[string, (e: any) => void]>([
    ['a match being played', (e) => { e.status.type.state = 'in'; e.status.type.completed = false }],
    ['a match called off', (e) => { e.status.type = { name: 'STATUS_POSTPONED', state: 'post', completed: false } }],
    ['an abandoned match marked complete', (e) => { e.status.type.name = 'STATUS_ABANDONED' }],
    ['a forfeit marked complete', (e) => { e.status.type.name = 'STATUS_FORFEIT' }],
    ['one still being played, whatever else it says', (e) => { e.status.type.state = 'in' }],
    ['one not marked complete, whatever else it says', (e) => { e.status.type.completed = false }],
    ['another match', (e) => { e.id = '1' }],
    ['a missing score', (e) => { delete e.competitions[0].competitors[0].score }],
    ['an empty score', (e) => { e.competitions[0].competitors[0].score = '' }],
    ['no teams', (e) => { e.competitions = [] }],
  ])('refuses %s', (_n, change) => expect(readFinal(chelsea, changed(football, change))).toBeNull())

  it('refuses a level basketball score, which can never be final', () =>
    expect(readFinal(hawks, changed(basketball, (e) => { for (const c of e.competitions[0].competitors) c.score = '102' }))).toBeNull())

  it('never reads missing corners as none', () => {
    const f = readFinal(chelsea, changed(football, (e) => { e.competitions[0].competitors[1].statistics = [] }))!
    expect(f.corners).toBeNull()
    expect(fromNumbers(readPick('corners-9.5', 'EPL') as MatchBet, f)).toBeNull()
    expect(fromNumbers(readPick('goals-2.5', 'EPL') as MatchBet, f)).toBe('No')
  })

  it('refuses half-time goals that do not add up to the final score', () => {
    const s = structuredClone(football.summary)
    s.header!.competitions![0].competitors![0].linescores![0].displayValue = '1'
    expect(readHalf(chelsea, { home: 0, away: 2 }, s)).toBeNull()
    expect(readHalf(chelsea, { home: 0, away: 2 }, { header: { ...football.summary.header, id: '1' } })).toBeNull()
    expect(readHalf(chelsea, { home: 0, away: 2 }, {})).toBeNull()
    const f = { ...finalOf(football), half: null }
    for (const pick of ['home-half', 'half-goals-0.5']) expect(fromNumbers(readPick(pick, 'EPL') as MatchBet, f)).toBeNull()
  })
})

describe('what the numbers decide', () => {
  const f: Final = { score: { home: 2, away: 1 }, corners: { home: 6, away: 4 }, half: { home: 0, away: 1 }, players: null }
  it.each([
    ['home', 'Yes'], ['draw', 'No'], ['away', 'No'],
    ['home-half', 'No'], ['away-half', 'Yes'],
    ['home-by-1.5', 'No'], ['away-by-1.5', 'No'],
    ['both-score', 'Yes'],
    ['goals-2.5', 'Yes'], ['goals-3.5', 'No'],
    ['half-goals-0.5', 'Yes'], ['half-goals-1.5', 'No'],
    ['home-goals-1.5', 'Yes'], ['away-goals-1.5', 'No'],
    ['corners-9.5', 'Yes'], ['corners-10.5', 'No'], ['home-corners-5.5', 'Yes'], ['away-corners-5.5', 'No'],
  ])('%s is %s', (pick, result) => expect(fromNumbers(readPick(pick, 'EPL') as MatchBet, f)).toBe(result))

  it('a draw decides all three winner bets', () => {
    const level = { ...f, score: { home: 1, away: 1 } }
    expect(['home', 'draw', 'away'].map((p) => fromNumbers(readPick(p, 'EPL') as MatchBet, level))).toEqual(['No', 'Yes', 'No'])
  })
})

describe('what the market paid', () => {
  const bet = (pick: string, m: Match = chelsea) => readPick(pick, m.league) as MatchBet
  const winner = football.markets.find((m) => m.slug === 'epl-che-ast-2026-12-21-ast')!
  const total = football.markets.find((m) => m.slug === 'epl-che-ast-2026-12-21-total-2pt5')!
  const nba = basketball.markets.find((m) => m.slug === 'nba-det-atl-2026-12-23')!

  it('picks the side by name, not by position', () => {
    expect(fromMarket(bet('away'), chelsea, winner)).toBe('Yes')
    expect(fromMarket(bet('goals-2.5'), chelsea, total)).toBe('No')
    expect(fromMarket(bet('home', hawks), hawks, nba)).toBe('Yes')
    const flipped = { ...nba, outcomes: [...nba.outcomes!].reverse(), outcomePrices: [...nba.outcomePrices!].reverse() }
    expect(fromMarket(bet('home', hawks), hawks, flipped)).toBe('Yes')
  })

  it.each<[string, Partial<SettledMarket>]>([
    ['one not settled yet', { resolved: false }],
    ['one still open', { closed: false }],
    ['one that split 50/50', { outcomePrices: [0.5, 0.5] }],
    ['one that is only nearly sure', { outcomePrices: [0.999, 0.001] }],
    ['one that paid both sides', { outcomePrices: [1, 1] }],
    ['one that paid nobody', { outcomePrices: [0, 0] }],
    ['one without prices', { outcomePrices: undefined }],
    ['one with a third outcome', { outcomes: ['Yes', 'No', 'Other'], outcomePrices: [1, 0, 0] }],
    ['one with more outcomes than prices', { outcomes: ['Yes', 'No', 'Other'] }],
    ['one with more prices than outcomes', { outcomePrices: [1, 0, 0] }],
    ['one that names the same side twice', { outcomes: ['Yes', 'Yes'] }],
    ['another address', { slug: 'epl-che-ast-2026-12-21-che' }],
    ['another question', { question: 'Will Chelsea FC win on 2026-12-21?' }],
    ['no question', { question: undefined }],
  ])('refuses %s', (_n, over) => expect(fromMarket(bet('away'), chelsea, { ...winner, ...over })).toBeNull())
})
