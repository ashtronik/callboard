import { describe, expect, it } from 'vitest'
import type { League, Match, Phase } from '../bets'
import { CATEGORIES } from '../categories'
import { catAt, catOf, comingUp, dayOf, leagueAt, leagueOf, LEAGUES, movedTo, ofPhase, sportAt, sportOf, sportOfLeague, SPORTS, sportsPage, type Filter } from '../sections'
import { matches, NOW } from './real'

const DAY = 86_400, sec = NOW / 1000
const of = (l: League) => matches.find((m) => m.league === l)!
let id = 0
const make = (league: League, inSec: number, over: Partial<Match> = {}): Match => ({ ...of(league), id: `${league}:${++id}`, kickoff: sec + inSec, ...over })
const many = (league: League, n: number, inSec: number, over: Partial<Match> = {}) => Array.from({ length: n }, (_, i) => make(league, inSec + i, over))
const unpriced = (m: Match) => ({ ...m, bets: m.bets.map((b) => ({ ...b, price: null })) })
const over = { state: 'post' as const, finished: true }
const page = (all: Match[], f: Partial<Filter> = {}) => sportsPage(all, { sport: null, league: null, phase: 'upcoming', day: null, ...f }, NOW)
const ids = (list: Match[]) => list.map((m) => m.id).sort()
const shown = (p: ReturnType<typeof page>) => p.sections.flatMap((s) => s.matches)

// Football on three days, basketball on four, some finished, one live and one without a price.
const all = [
  ...many('EPL', 2, 3600), ...many('EPL', 8, DAY), ...many('EPL', 1, 3 * DAY),
  ...many('NBA', 1, 7200), ...many('NBA', 11, DAY), ...many('NBA', 4, 2 * DAY), ...many('NBA', 4, 3 * DAY), unpriced(make('NBA', DAY)),
  ...many('EPL', 7, -5 * 3600, over), ...many('NBA', 1, -4 * 3600, over), make('NBA', -600, { state: 'in' }),
]
const places: Pick<Filter, 'sport' | 'league'>[] = [{ sport: null, league: null }, ...SPORTS.map((sport) => ({ sport, league: null })), ...LEAGUES.map((league) => ({ sport: sportOfLeague(league), league }))]

describe('the sports page', () => {
  it('shows exactly the matches of the filter, for every sport, league, status and day', () => {
    let tried = 0
    for (const place of places) for (const phase of ['upcoming', 'live', 'finished'] as Phase[]) {
      const inPlace = ofPhase(phase, all, NOW).filter((m) => (place.league ? m.league === place.league : !place.sport || sportOfLeague(m.league) === place.sport))
      for (const day of [null, ...new Set(inPlace.map(dayOf))]) {
        const p = page(all, { ...place, phase, day }), want = inPlace.filter((m) => !day || dayOf(m) === day), name = `${place.league ?? place.sport} ${phase} ${day}`
        expect(ids(shown(p)), name).toEqual(ids(want))
        if (want.length) for (const m of p.extra) {
          expect(inPlace, name).not.toContain(m)
          expect(ofPhase(phase, all, NOW), name).toContain(m)
          if (day) expect(dayOf(m), name).toBe(day)
        }
        tried++
      }
    }
    expect(tried).toBeGreaterThan(25)
  })
  it('gives every league its own section, also one that only plays days later', () => {
    const p = page([...many('NBA', 20, 60), make('EPL', 5 * DAY)])
    expect(p.sections.map((s) => [s.key, s.matches.length, s.to])).toEqual([['EPL', 1, '/sports/premier-league'], ['NBA', 20, '/sports/nba']])
  })
  it('splits one league by day, and a day leads to that day alone', () => {
    const p = page(all, { sport: 'Basketball' })
    expect(p.sections.map((s) => [s.matches.length, s.first])).toEqual([[1, 3], [11, 3], [4, 3], [4, 3]])
    const q = new URL(p.sections[1].to!, 'http://x').searchParams.get('day')
    const one = page(all, { sport: 'Basketball', day: q })
    expect(one.sections).toHaveLength(1)
    expect(one.sections[0]).toMatchObject({ title: one.day!.name, sub: 'NBA', first: 9, to: undefined })
    expect(one.sections[0].matches).toHaveLength(11)
  })
  it('keeps the status in its links', () => {
    expect(page(all, { phase: 'finished' }).sections[0].to).toBe('/sports/premier-league?show=finished')
    expect(page(all, { sport: 'Football', phase: 'finished' }).sections[0].to).toContain('/sports/football?show=finished&day=')
  })
  it('names what it adds below a short page', () => {
    const quiet = [make('EPL', 3600), ...many('NBA', 4, 7200), ...many('NBA', 4, DAY)]
    const today = page(quiet, { sport: 'Football', day: dayOf(quiet[0]) })
    expect([today.extraTitle, today.extra.length]).toEqual([`Also on ${today.day!.name}`, 4])
    expect(page(quiet, { sport: 'Football' }).extraTitle).toBe('In other sports')
    expect(page(many('EPL', 20, 60), { sport: 'Football' }).extra).toEqual([])
  })
  it('says what comes next when nothing is live', () => {
    const p = page(many('NBA', 9, 60), { sport: 'Basketball', phase: 'live' })
    expect([p.sections.length, p.extraTitle, p.extra.length]).toEqual([0, 'Coming up next', 6])
    expect(page([]).extra).toEqual([])
  })
  it('shows all days when the chosen one is over', () => expect(page(all, { sport: 'Basketball', day: '2020-01-01' }).sections).toHaveLength(4))
})

it('hides a match until it has a price, but not when prices can’t be read at all', () => {
  const m = unpriced(make('EPL', 60))
  expect(comingUp([m], NOW)).toEqual([])
  expect(comingUp([{ ...m, pricesDown: true }], NOW)).toHaveLength(1)
})

describe('addresses', () => {
  it('lead back to the same place', () => {
    for (const l of LEAGUES) expect(leagueOf(leagueAt(l).slice(8))).toBe(l)
    for (const s of SPORTS) expect(sportOf(sportAt(s).slice(8))).toBe(s)
    for (const c of CATEGORIES.filter((x) => x !== 'Sports')) expect(catOf(catAt(c).slice(9))).toBe(c)
    expect([leagueOf('la-liga-2'), sportOf('chess'), catOf('nope'), catOf(undefined)]).toEqual([null, null, null, null])
  })
  it('from before still work', () => {
    const to = (url: string) => { const u = new URL(url, 'http://x'); return movedTo(u.pathname, u.searchParams) }
    expect(to('/?q=man utd')).toBe('/markets?q=man%20utd')
    expect(to('/?c=Crypto')).toBe('/markets/crypto')
    expect(to('/?c=Sports')).toBe('/sports')
    expect(to('/sports?league=EPL')).toBe('/sports/premier-league')
    expect(to('/sports?league=NBA&show=finished')).toBe('/sports/nba?show=finished')
    expect(to('/sports?league=XXX')).toBe('/sports')
    for (const url of ['/', '/?c=Nope', '/?q=%20', '/?utm=x', '/sports', '/sports?show=live', '/markets?q=btc', '/sports/nba']) expect(to(url), url).toBeNull()
  })
})
