// How markets and matches are split over pages.
import { byDay, inPhase, LEAGUE_NAMES, sidesOf, type League, type Match, type Phase } from './bets'
import { CATEGORIES } from './categories'

export const LEAGUES = Object.keys(LEAGUE_NAMES) as League[]
export const SPORTS = ['Football', 'Basketball', 'American football'] as const
export type Sport = (typeof SPORTS)[number]
const PLACE: Record<League, { slug: string; sport: Sport }> = {
  EPL: { slug: 'premier-league', sport: 'Football' },
  LAL: { slug: 'la-liga', sport: 'Football' },
  SEA: { slug: 'serie-a', sport: 'Football' },
  ELC: { slug: 'championship', sport: 'Football' },
  FL1: { slug: 'ligue-1', sport: 'Football' },
  NBA: { slug: 'nba', sport: 'Basketball' },
  NFL: { slug: 'nfl', sport: 'American football' },
}
export const leagueAt = (l: League) => `/sports/${PLACE[l].slug}`
export const leagueOf = (slug: string | undefined) => LEAGUES.find((l) => PLACE[l].slug === slug) ?? null
export const sportOfLeague = (l: League): Sport => PLACE[l].sport
export const sportAt = (s: Sport) => `/sports/${s.toLowerCase().replace(' ', '-')}`
export const sportOf = (slug: string | undefined) => SPORTS.find((s) => sportAt(s) === `/sports/${slug}`) ?? null

export const catAt = (c: string) => (c === 'Sports' ? '/sports' : `/markets/${c.toLowerCase()}`)
export const catOf = (slug: string | undefined) => CATEGORIES.find((c) => c.toLowerCase() === slug) ?? null

/** Where an address from before the sections goes now, or null when it is not an old one. */
export function movedTo(path: string, params: URLSearchParams): string | null {
  const q = params.get('q')?.trim(), c = catOf(params.get('c')?.toLowerCase())
  if (path === '/') return q ? `/markets?q=${encodeURIComponent(q)}` : c ? catAt(c) : null
  if (path !== '/sports' || !params.has('league')) return null
  const league = LEAGUES.find((l) => l === params.get('league')), rest = new URLSearchParams(params)
  rest.delete('league')
  return `${league ? leagueAt(league) : '/sports'}${rest.size ? `?${rest}` : ''}`
}

/** A coming match is shown once it has a price. When prices can't be read at all it stays, so an outage doesn't empty the page. */
export const isReady = (m: Match) => m.pricesDown || sidesOf(m).some((s) => s.bet.price)
export const comingUp = (matches: Match[], now: number) => inPhase(matches, 'upcoming', now).filter(isReady)

/** Matches in one section before "See all" or "Show more". */
const ROW = 3, ROWS = 6, FULL = 9
export const STEP = ROWS
/** The day of a match where the reader is, as 2026-12-28. */
export const dayOf = (m: Match) => new Date(m.kickoff * 1000).toLocaleDateString('en-CA')
export const ofPhase = (p: Phase, list: Match[], now: number) => (p === 'upcoming' ? comingUp(list, now) : inPhase(list, p, now))

export interface Section { key: string; title: string; sub?: string; matches: Match[]; first: number; to?: string }
export interface Filter { sport: Sport | null; league: League | null; phase: Phase; day: string | null }

/** A sport is split by league, one league by day, and a chosen day shows that day only.
    Matches from outside the filter are never in a section: they are in `extra`, under a title that says what they are. */
export function sportsPage(all: Match[], { sport, league, phase, day: asked }: Filter, now: number) {
  const within = (m: Match) => (league ? m.league === league : !sport || sportOfLeague(m.league) === sport)
  const mine = all.filter(within), list = ofPhase(phase, mine, now), days = byDay(list)
  const leagues = sport ? LEAGUES.filter((l) => sportOfLeague(l) === sport && all.some((m) => m.league === l)) : []
  const day = days.find((d) => dayOf(d.matches[0]) === asked) ?? null
  const here = league ? leagueAt(league) : sport ? sportAt(sport) : '/sports'
  const address = (path: string, next: Record<string, string> = {}) => { const q = new URLSearchParams({ ...(phase !== 'upcoming' && { show: phase }), ...next }).toString(); return q ? `${path}?${q}` : path }
  const byLeague = (from: Match[], first: (groups: number) => number): Section[] => {
    const groups = LEAGUES.map((l) => ({ l, matches: from.filter((m) => m.league === l) })).filter((g) => g.matches.length)
    return groups.map(({ l, matches }) => ({ key: l, title: LEAGUE_NAMES[l], sub: sport ? undefined : sportOfLeague(l), matches, first: first(groups.length), to: day ? undefined : address(leagueAt(l)) }))
  }
  const byDate = (): Section[] => days.map((d) => ({ key: dayOf(d.matches[0]), title: d.name, matches: d.matches, first: days.length > 2 ? ROW : ROWS, to: address(here, { day: dayOf(d.matches[0]) }) }))
  let sections: Section[]
  if (day) {
    sections = byLeague(day.matches, (n) => (n > 1 ? ROWS : FULL))
    if (sections.length === 1) sections = [{ ...sections[0], title: day.name, sub: sections[0].title }]
  } else sections = league || leagues.length === 1 ? byDate() : byLeague(list, (n) => (n > 2 ? ROW : ROWS))

  // A short page goes on with matches that fit the same filters elsewhere: the same day, or the same status.
  const onPage = sections.reduce((n, g) => n + Math.min(g.first, g.matches.length), 0)
  let extra: Match[] = [], extraTitle = ''
  if (!list.length) {
    const next = comingUp(mine, now)
    extra = (next.length ? next : comingUp(all, now)).slice(0, ROWS)
    extraTitle = 'Coming up next'
  } else if (onPage < FULL) {
    const others = ofPhase(phase, all, now).filter((m) => !within(m) && (!day || dayOf(m) === dayOf(day.matches[0])))
    const near = others.filter((m) => sportOfLeague(m.league) === sport)
    extra = [...near, ...others.filter((m) => !near.includes(m))].slice(0, Math.max(ROW, FULL - onPage))
    extraTitle = day ? `Also on ${day.name}` : near.length ? `More ${sport!.toLowerCase()}` : 'In other sports'
  }
  return { mine, days, day, leagues, sections, extra, extraTitle }
}
