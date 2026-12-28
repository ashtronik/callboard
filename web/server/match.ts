// Matches from ESPN's public scoreboard (no key): who plays, when, the score.
import { HttpError } from './http.js'
import { remember } from './remember.js'
import type { League } from '../src/lib/liveRules.js'

export const LEAGUE_PATH: Record<League, string> = {
  EPL: 'soccer/eng.1', LAL: 'soccer/esp.1', SEA: 'soccer/ita.1', ELC: 'soccer/eng.2', FL1: 'soccer/fra.1', NBA: 'basketball/nba',
  NFL: 'football/nfl',
}
export type { League }
export const isLeague = (s: string): s is League => Object.hasOwn(LEAGUE_PATH, s)

export interface Team {
  /** ESPN's number for the team. */
  id: string
  name: string
  /** Short name for questions: "Knicks", "Man City". */
  short: string
  /** ESPN's letters: "NY", "MNC". */
  letters: string
  logo: string
  /** The club's main colour as "#660e36", or "" when ESPN has none. */
  color: string
  score: number
}

export interface Match {
  league: League
  eventId: string
  home: Team
  away: Team
  kickoff: number
  /** Before, during or after play. */
  state: 'pre' | 'in' | 'post'
  /** Played to the end: false for postponed or abandoned matches. */
  finished: boolean
  /** Too close to the end for live bets, see `isClosing`. */
  closing: boolean
  /** "FT", "Q3 4:12", "Postponed". */
  detail: string
  /** Red cards and corners so far, both teams together. Football only. */
  reds: number
  corners: number
}

interface Competitor {
  homeAway?: string
  score?: string
  statistics?: { name?: string; displayValue?: string }[]
  team?: { id?: string; displayName?: string; shortDisplayName?: string; abbreviation?: string; logo?: string; color?: string }
}
/** One match as ESPN sends it. */
export interface Event {
  id?: string
  date?: string
  status?: { period?: number; clock?: number; type?: { name?: string; state?: string; completed?: boolean; shortDetail?: string } }
  competitions?: { timeValid?: boolean; competitors?: Competitor[]; details?: { redCard?: boolean }[] }[]
}

/** ESPN's short names that are cut off, or shared with a team in another league. */
const SHORT: Record<string, string> = {
  'Tottenham Hotspur': 'Tottenham',
  'Crystal Palace': 'Crystal Palace',
  'Nottingham Forest': 'Nottingham Forest',
  Middlesbrough: 'Middlesbrough',
  'AS Roma': 'Roma',
  'Le Havre AC': 'Le Havre',
}

function team(c: Competitor | undefined): Team | null {
  const t = c?.team
  if (!t?.displayName) return null
  return {
    id: t.id ?? '',
    name: t.displayName,
    short: SHORT[t.displayName] ?? t.shortDisplayName ?? t.displayName,
    letters: t.abbreviation ?? '',
    logo: t.logo?.startsWith('https://') ? t.logo : '',
    color: /^[0-9a-f]{6}$/i.test(t.color ?? '') ? `#${t.color}` : '',
    score: Number(c?.score ?? 0),
  }
}

/**
 * Seconds left in the last quarter when live basketball bets close.
 * Measured on 13 games that ended within 5 points or in overtime (Dec 18-23,
 * 2026): the price moves 2¢ in a normal minute of the third quarter, and in the
 * last 3 minutes one minute in ten moves it 28¢ or more. One basket seen early
 * is worth too much there. ESPN has been up to 211 s late, so we stop at 5:00.
 */
export const CLOSING = 300

/** Basketball only. A clock that can't be read counts as the end, not as open. */
export function isClosing(league: League, s: Event['status']): boolean {
  if (league !== 'NBA' || s?.type?.state !== 'in') return false
  const { period, clock } = s
  if (!period || period > 4) return true
  if (period < 4) return false
  // Between periods ESPN's clock can say 12:00 again, so it only counts while playing.
  return s.type.name !== 'STATUS_IN_PROGRESS' || typeof clock !== 'number' || clock <= CLOSING
}

const cornersOf = (c: Competitor) => Number(c.statistics?.find((s) => s.name === 'wonCorners')?.displayValue ?? 0)

export function readMatch(league: League, e: Event): Match | null {
  const game = e.competitions?.[0]
  const home = team(game?.competitors?.find((t) => t.homeAway === 'home'))
  const away = team(game?.competitors?.find((t) => t.homeAway === 'away'))
  const state = e.status?.type?.state
  const kickoff = Math.floor(Date.parse(e.date ?? '') / 1000)
  // A match without a confirmed start time can't have bets that close on time.
  if (!e.id || !home || !away || !kickoff || game?.timeValid === false) return null
  if (state !== 'pre' && state !== 'in' && state !== 'post') return null
  return {
    league,
    eventId: e.id,
    home,
    away,
    kickoff,
    state,
    finished: state === 'post' && e.status?.type?.completed === true,
    closing: isClosing(league, e.status),
    detail: e.status?.type?.shortDetail ?? '',
    reds: game?.details?.filter((d) => d.redCard).length ?? 0,
    corners: (game?.competitors ?? []).reduce((n, c) => n + cornersOf(c), 0),
  }
}

/** ESPN gives the same data at two addresses. One can be out of reach while the other works (seen Dec 26, 2026). */
const HOSTS = ['site.api.espn.com', 'site.web.api.espn.com']
/** The one that answered last is asked first, so an outage costs one wait and not one for every question. */
let first = 0

/** ESPN answered, and there is no such thing. */
class Unknown extends Error {}

export async function espn(league: League, path: string): Promise<unknown> {
  const start = first
  for (let tries = 0; ; tries++) {
    const at = (start + tries) % HOSTS.length
    try {
      const res = await fetch(`https://${HOSTS[at]}/apis/site/v2/sports/${LEAGUE_PATH[league]}/${path}`, {
        signal: AbortSignal.timeout(5_000),
      })
      if (res.status === 404) throw new Unknown('espn 404')
      if (!res.ok) throw new Error(`espn ${res.status}`)
      const got = await res.json()
      first = at
      return got
    } catch (e) {
      if (tries || e instanceof Unknown) throw e
    }
  }
}

export async function fetchMatch(league: League, eventId: string): Promise<Match> {
  try {
    const match = readMatch(league, (await espn(league, `scoreboard/${eventId}`)) as Event)
    if (!match) throw new Error('espn: unexpected answer')
    return match
  } catch (e) {
    if (e instanceof Unknown) throw new HttpError(404, 'No such match.', 'not_found')
    console.error('score source failed', league, eventId, e)
    throw new HttpError(503, "We can't check the match right now. Try again in a moment.", 'no_score')
  }
}

const DAY = 86_400_000
/** ESPN files every match under its date in New York. */
const espnDay = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(ms).replaceAll('-', '')

/** Every match from yesterday to `ahead` days from now, soonest first. */
export async function fetchMatches(league: League, ahead: number): Promise<Match[]> {
  const days = Array.from({ length: ahead + 2 }, (_, i) => i - 1)
  const lists = await Promise.allSettled(days.map((d) => {
    const day = espnDay(Date.now() + d * DAY)
    // Only today and yesterday have scores that move.
    return remember(`day:${league}:${day}`, d < 1 ? 20_000 : 600_000, async () =>
      ((await espn(league, `scoreboard?dates=${day}`)) as { events?: Event[] }).events ?? [])
  }))
  const failed = lists.filter((l) => l.status === 'rejected')
  if (failed.length) console.error('match list incomplete', league, failed.length, failed[0].reason)
  if (failed.length === lists.length) throw new HttpError(503, "We can't load the matches right now. Try again in a moment.", 'no_matches')
  const found = new Map<string, Match>()
  for (const l of lists) for (const e of l.status === 'fulfilled' ? l.value : []) {
    const match = readMatch(league, e)
    if (match) found.set(match.eventId, match)
  }
  return [...found.values()].sort((a, b) => a.kickoff - b.kickoff)
}
