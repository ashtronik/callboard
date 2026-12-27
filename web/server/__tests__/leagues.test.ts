import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isFootball, SPORT } from '../../src/lib/liveRules'
import { marketFor, marketMatch, pickOf, readPick, readQuestion, STATS, type MatchBet } from '../bets'
import { fetchPlayerOffers } from '../bookmakers'
import { LEAGUE_PATH, readMatch, type Event, type League, type Match } from '../match'
import { readMatchId } from '../list'
import { betKey, refFor, refOf } from '../live'
import { fetchMainOffers, fetchOffers } from '../offers'
import { fromMarket, fromNumbers, readFinal, readHalf, type SettledMarket, type Summary } from '../results'

// One finished match from each league added on Dec 27, 2026, as ESPN and the
// market gave it: Valencia 0-2 Espanyol, Lecce 1-5 Inter, Charlton 2-1
// Southampton, PSG 2-0 Paris FC. Two from the NFL: Falcons at Commanders, and
// Ravens at Steelers, which ended level at 13-13.
interface Finished { league: League; event: Event; summary: Summary; markets: SettledMarket[] }
const finished = JSON.parse(readFileSync(resolve(__dirname, 'fixtures/finished-leagues.json'), 'utf8')) as Finished[]
const matchOf = (g: Finished) => readMatch(g.league, g.event)!
const football = finished.filter((g) => isFootball(g.league)), [falcons, level] = finished.filter((g) => g.league === 'NFL')
const named = (g: Finished) => [g.league, g] as const

describe('the leagues after the first two', () => {
  it.each(finished.map(named))('%s: ESPN and the market agree on every bet we offer', (_n, g) => {
    const match = matchOf(g), final = readFinal(match, g.event)!
    final.half = readHalf(match, final.score, g.summary)
    const results: string[] = []
    for (const m of g.markets) {
      const bet = readQuestion(m.question ?? '', match)
      if (!bet || !readPick(pickOf(bet), g.league)) continue
      const paid = fromMarket(bet, match, m)
      if (!paid) continue
      expect(`${pickOf(bet)} ${fromNumbers(bet, final)}`).toBe(`${pickOf(bet)} ${paid}`)
      results.push(pickOf(bet))
    }
    const always = isFootball(g.league) ? ['home', 'draw', 'away', 'goals-2.5', 'both-score', 'home-half'] : ['points-42.5', 'home-by-3.5', 'away-by-3.5']
    expect(results).toEqual(expect.arrayContaining(always))
    expect(results.length).toBeGreaterThanOrEqual(g === level ? 10 : 20)
  })

  it.each(football.map(named))('%s: the other team’s market never decides a bet', (_n, g) => {
    const match = matchOf(g)
    const of = (pick: string) => g.markets.find((m) => m.slug === marketFor(readPick(pick, g.league) as MatchBet, match))!
    expect(fromMarket(readPick('home', g.league) as MatchBet, match, of('away'))).toBeNull()
    expect(fromMarket(readPick('home', g.league) as MatchBet, match, { ...of('away'), slug: of('home').slug })).toBeNull()
  })

  it.each(finished.map(named))('%s: has no player bets and never pays for player prices', async (_n, g) => {
    expect(STATS[g.league]).toEqual([])
    expect(readPick('player-123-goals-0.5', g.league)).toBeNull()
    const asked = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no calls'))
    const soon = { ...matchOf(g), state: 'pre' as const, kickoff: Math.floor(Date.now() / 1000) + 3600 }
    expect((await fetchPlayerOffers(soon)).offers).toEqual([])
    expect(asked).not.toHaveBeenCalled()
  })

  // "FL1" has a digit: its pages said "No such match", and its bets would never have been paid.
  it.each(Object.keys(SPORT) as League[])('%s: its matches open and its bets can be found again to pay them', (league) => {
    expect(readMatchId(`${league}:401876370`)).toEqual([league, '401876370'])
    const own = finished.find((g) => g.league === league)
    if (!own) return
    const ref = refFor(matchOf(own), readPick('home', league)!)!
    expect(refOf(betKey(ref))).toEqual(ref)
  })

  it('every league has a sport and an address for results', () => expect(Object.keys(LEAGUE_PATH).sort()).toEqual(Object.keys(SPORT).sort()))
})

describe('the NFL', () => {
  const winner = (g: Finished) => g.markets.find((m) => m.slug === marketMatch(matchOf(g)))!
  const home = readPick('home', 'NFL') as MatchBet

  it('has one winner bet for both teams, and no draw', () => {
    expect(marketFor(home, matchOf(falcons))).toBe('nfl-atl-was-2026-12-20')
    expect([readPick('away', 'NFL'), readPick('draw', 'NFL')]).toEqual([null, null])
    expect(fromMarket(home, matchOf(falcons), winner(falcons))).toBe(fromNumbers(home, readFinal(matchOf(falcons), falcons.event)!))
  })

  // The two sources can't agree, so nobody is paid as a winner and everyone gets their money back.
  it('a level game never has a winner', () => {
    const final = readFinal(matchOf(level), level.event)!
    expect(final.score).toEqual({ home: 13, away: 13 })
    expect(fromMarket(home, matchOf(level), winner(level))).toBeNull()
    expect(fromMarket(home, matchOf(level), { ...winner(level), resolved: true })).toBeNull()
  })
})

describe('clubs whose names share words', () => {
  const at = (league: League, home: string, away: string): Match => {
    const t = (name: string) => ({ id: '1', name, short: name, letters: 'XXX', logo: '', color: '', score: 0 })
    return { ...matchOf(finished[0]), league, home: t(home), away: t(away), kickoff: Date.parse('2027-01-02T20:00Z') / 1000 }
  }
  const who = (question: string, m: Match) => { const b = readQuestion(question, m); return b && pickOf(b) }

  it.each<[League, string, string, string, string, string]>([
    ['LAL', 'Espanyol', 'Barcelona', 'RCD Espanyol de Barcelona', 'FC Barcelona', 'lal-esp-bar-2027-01-02'],
    ['LAL', 'Atlético Madrid', 'Real Madrid', 'Club Atlético de Madrid', 'Real Madrid CF', 'lal-mad-rea-2027-01-02'],
    ['LAL', 'Rayo Vallecano', 'Atlético Madrid', 'Rayo Vallecano de Madrid', 'Club Atlético de Madrid', 'lal-ray-mad-2027-01-02'],
    ['LAL', 'Racing Santander', 'Athletic Club', 'Real Racing Club', 'Athletic Club', 'lal-rrc-bil-2027-01-02'],
    ['SEA', 'AC Milan', 'Internazionale', 'AC Milan', 'FC Internazionale Milano', 'sea-mil-int-2027-01-02'],
    ['FL1', 'Paris FC', 'Paris Saint-Germain', 'Paris FC', 'Paris Saint-Germain FC', 'fl1-pfc-psg-2027-01-02'],
    ['ELC', 'Sheffield United', 'West Ham United', 'Sheffield United FC', 'West Ham United FC', 'elc-she-whu-2027-01-02'],
  ])('%s: %s v %s', (league, home, away, homeName, awayName, slug) => {
    const m = at(league, home, away)
    expect(marketMatch(m)).toBe(slug)
    expect(who(`Will ${homeName} win on 2027-01-02?`, m)).toBe('home')
    expect(who(`Will ${awayName} win on 2027-01-02?`, m)).toBe('away')
    expect(who(`Spread: ${awayName} (-1.5)`, m)).toBe('away-by-1.5')
  })

  it('a club we have no letters for has no bets', () => expect(marketMatch(at('LAL', 'Real Oviedo', 'Barcelona'))).toBeNull())
})

describe('a match whose markets are not there yet', () => {
  afterEach(() => { vi.restoreAllMocks() })
  const soon = (id: string): Match => ({ ...matchOf(finished[2]), eventId: id, state: 'pre', kickoff: Date.parse('2027-01-01T15:00Z') / 1000 + Number(id) * 86_400 })
  const answer = (status: number) => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{}', { status }))

  it('has no bets, and that is not a failure', async () => {
    answer(404)
    await expect(fetchMainOffers(soon('1'))).resolves.toEqual([])
    await expect(fetchOffers(soon('2'))).resolves.toEqual([])
    await expect(fetchMainOffers({ ...matchOf(falcons), state: 'pre', kickoff: matchOf(falcons).kickoff + 86_400 * 365 })).resolves.toEqual([])
  })

  it('is still a failure when the prices could not be read', async () => {
    answer(500)
    await expect(fetchMainOffers(soon('3'))).rejects.toThrow('coinstats 500')
  })

})
