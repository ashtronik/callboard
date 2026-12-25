// Where a match stands, from ESPN's public scoreboard (no key).
import { HttpError } from './http.js'

export const LEAGUE_PATH = { NBA: 'basketball/nba', EPL: 'soccer/eng.1' } as const
export type League = keyof typeof LEAGUE_PATH

export interface Match {
  home: string
  away: string
  /** Short names for questions: "Knicks", "Man City". */
  homeShort: string
  awayShort: string
  homeScore: number
  awayScore: number
  kickoff: number
  /** Before, during or after play. */
  state: 'pre' | 'in' | 'post'
  /** Played to the end: false for postponed or abandoned matches. */
  finished: boolean
}

interface Event {
  date?: string
  status?: { type?: { state?: string; completed?: boolean } }
  competitions?: { competitors?: { homeAway?: string; score?: string; team?: { displayName?: string; shortDisplayName?: string } }[] }[]
}

export function readMatch(e: Event): Match | null {
  const teams = e.competitions?.[0]?.competitors ?? []
  const home = teams.find((t) => t.homeAway === 'home'), away = teams.find((t) => t.homeAway === 'away')
  const state = e.status?.type?.state
  const kickoff = Math.floor(Date.parse(e.date ?? '') / 1000)
  if (!home?.team?.displayName || !away?.team?.displayName || !kickoff) return null
  if (state !== 'pre' && state !== 'in' && state !== 'post') return null
  return {
    home: home.team.displayName,
    away: away.team.displayName,
    homeShort: home.team.shortDisplayName ?? home.team.displayName,
    awayShort: away.team.shortDisplayName ?? away.team.displayName,
    homeScore: Number(home.score ?? 0),
    awayScore: Number(away.score ?? 0),
    kickoff,
    state,
    finished: state === 'post' && e.status?.type?.completed === true,
  }
}

export async function fetchMatch(league: League, eventId: string): Promise<Match> {
  try {
    const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${LEAGUE_PATH[league]}/scoreboard/${eventId}`, {
      signal: AbortSignal.timeout(5_000),
    })
    if (!res.ok) throw new Error(`espn ${res.status}`)
    const match = readMatch((await res.json()) as Event)
    if (!match) throw new Error('espn: unexpected answer')
    return match
  } catch (e) {
    console.error('score source failed', league, eventId, e)
    throw new HttpError(503, "We can't check the match right now. Try again in a moment.", 'no_score')
  }
}
