// The kinds of bet a match can have: their short name on Stellar, the wording
// people see, and which outside market gives the real price.
//
//   home, away, draw                    who wins
//   home-half, away-half                who leads at half-time
//   home-by-1.5                         wins by more than 1.5
//   both-score                          both teams score
//   goals-2.5, points-213.5, corners-9.5   more than this many in the match
//   half-goals-0.5                      in the first half
//   home-goals-1.5, away-corners-5.5    by one team
//   player-4240-goals-0.5               by one player (ESPN's number for them)
import { sameTeam } from '../../estimate/index.mjs'
import type { League, Match, Team } from './match.js'

export type Side = 'home' | 'away'
export type Stat = 'goals' | 'assists' | 'shots' | 'cards' | 'points' | 'rebounds' | 'threes'
/** What can be bet on a player, in the order it is shown. */
export const STATS: Record<League, readonly Stat[]> = {
  EPL: ['goals', 'assists', 'shots', 'cards'],
  NBA: ['points', 'rebounds', 'assists', 'threes'],
}

/** A bet on the match or a team, priced by a prediction market. */
export type MatchBet =
  | { kind: 'win'; side: Side | 'draw' }
  | { kind: 'half'; side: Side }
  | { kind: 'by'; side: Side; line: string }
  | { kind: 'both' }
  | { kind: 'over'; what: 'goals' | 'points' | 'corners'; of: Side | 'half' | 'match'; line: string }
/** A bet on one player, priced by bookmakers. */
export interface PlayerBet { kind: 'player'; id: string; stat: Stat; line: string }
export type Bet = MatchBet | PlayerBet

export function pickOf(b: Bet): string {
  switch (b.kind) {
    case 'player': return `player-${b.id}-${b.stat}-${b.line}`
    case 'win': return b.side
    case 'half': return `${b.side}-half`
    case 'by': return `${b.side}-by-${b.line}`
    case 'both': return 'both-score'
    case 'over': return `${b.of === 'match' ? '' : `${b.of}-`}${b.what}-${b.line}`
  }
}

/** Reads a short name back. Null for anything we don't offer in that league. */
export function readPick(pick: string, league: League): Bet | null {
  const player = /^player-([1-9]\d{0,9})-([a-z]+)-((?:0|[1-9]\d?)\.5)$/.exec(pick)
  if (player) {
    const stat = STATS[league].find((s) => s === player[2])
    return stat ? { kind: 'player', id: player[1], stat, line: player[3] } : null
  }
  const football = league === 'EPL'
  // One basketball market covers both teams: "No" on the home team is the away team.
  if (pick === 'home' || (football && (pick === 'away' || pick === 'draw'))) return { kind: 'win', side: pick }
  let m = /^(home|away)-by-(\d{1,2}\.5)$/.exec(pick)
  if (m) return { kind: 'by', side: m[1] as Side, line: m[2] }
  if (!football) {
    m = /^points-(\d{2,3}\.5)$/.exec(pick)
    return m && { kind: 'over', what: 'points', of: 'match', line: m[1] }
  }
  if (pick === 'both-score') return { kind: 'both' }
  m = /^(home|away)-half$/.exec(pick)
  if (m) return { kind: 'half', side: m[1] as Side }
  m = /^(?:(home|away|half)-)?(goals|corners)-(\d{1,2}\.5)$/.exec(pick)
  // Nobody publishes first-half corners to check the result against.
  if (!m || (m[1] === 'half' && m[2] === 'corners')) return null
  return { kind: 'over', what: m[2] as 'goals' | 'corners', of: (m[1] ?? 'match') as Side | 'half' | 'match', line: m[3] }
}

// ---------- wording ----------

const teams = (side: Side, m: Match): [Team, Team] => (side === 'home' ? [m.home, m.away] : [m.away, m.home])

/** Short wording for a page that already names the match. */
export function label(b: MatchBet, m: Match): string {
  switch (b.kind) {
    case 'win': return b.side === 'draw' ? 'Draw' : `${m[b.side].short} to win`
    case 'half': return `${m[b.side].short} to lead at half-time`
    case 'by': return `${m[b.side].short} to win by ${Math.ceil(Number(b.line))} or more`
    case 'both': return 'Both teams to score'
    case 'over':
      if (b.of === 'match') return `Over ${b.line} ${b.what}`
      return b.of === 'half' ? `Over ${b.line} first-half ${b.what}` : `${m[b.of].short} over ${b.line} ${b.what}`
  }
}

/** Full wording, stored on Stellar with the bet. */
export function question(b: MatchBet, m: Match): string {
  const both = `${m.home.short} v ${m.away.short}`
  if (b.kind === 'both' || (b.kind === 'win' && b.side === 'draw')) return `${both}: ${label(b, m).toLowerCase()}`
  if (b.kind === 'over') {
    if (b.of === 'match' || b.of === 'half') return `${both}: ${label(b, m).toLowerCase()}`
    const [team, other] = teams(b.of, m)
    return `${team.short} over ${b.line} ${b.what} v ${other.short}`
  }
  const [team, other] = teams(b.side as Side, m)
  if (b.kind === 'win') return `${team.short} to beat ${other.short}`
  if (b.kind === 'half') return `${team.short} to lead ${other.short} at half-time`
  return `${team.short} to beat ${other.short} by ${Math.ceil(Number(b.line))} or more`
}

/** The groups on a match page, in the order they are shown. */
export const GROUPS = [
  'Result', 'Goals', 'Points', 'Winning margin', 'Half-time', 'Corners',
  'To score', 'Assists', 'Shots on target', 'To be booked', 'Player points', 'Rebounds', 'Three-pointers',
] as const
export type Group = (typeof GROUPS)[number]
const STAT_GROUP: Record<Stat, Group> = {
  goals: 'To score', assists: 'Assists', shots: 'Shots on target', cards: 'To be booked',
  points: 'Player points', rebounds: 'Rebounds', threes: 'Three-pointers',
}
export function group(b: Bet): Group {
  if (b.kind === 'player') return STAT_GROUP[b.stat]
  if (b.kind === 'win') return 'Result'
  if (b.kind === 'by') return 'Winning margin'
  if (b.kind === 'both') return 'Goals'
  if (b.kind === 'half' || b.of === 'half') return 'Half-time'
  return b.what === 'corners' ? 'Corners' : b.what === 'points' ? 'Points' : 'Goals'
}

/**
 * Seconds between calling a result and paying it. Longer for numbers that get
 * revised: 3 of 1,021 basketball player lines were, by one (Dec 25, 2026).
 */
export function holdFor(b: Bet): number {
  if (b.kind === 'player') return b.stat === 'goals' || b.stat === 'cards' ? 3_600 : 12 * 3_600
  return b.kind === 'over' && b.what === 'corners' ? 3_600 : 600
}

// ---------- where the real price comes from ----------

/** Team letters used in market addresses, by ESPN's team name. */
const EPL_LETTERS: Record<string, string> = {
  'AFC Bournemouth': 'bou', Arsenal: 'ars', 'Aston Villa': 'ast', Brentford: 'bre',
  'Brighton & Hove Albion': 'bri', Chelsea: 'che', 'Coventry City': 'cov', 'Crystal Palace': 'cry',
  Everton: 'eve', Fulham: 'ful', 'Hull City': 'hul', 'Ipswich Town': 'ips', 'Leeds United': 'lee',
  Liverpool: 'liv', 'Manchester City': 'mac', 'Manchester United': 'mun', 'Newcastle United': 'new',
  'Nottingham Forest': 'not', Sunderland: 'sun', 'Tottenham Hotspur': 'tot',
}
/** Only the teams whose ESPN letters differ. */
const NBA_LETTERS: Record<string, string> = { GS: 'gsw', NO: 'nop', NY: 'nyk', SA: 'sas', UTAH: 'uta', WSH: 'was' }

const letters = (league: League, t: Team) =>
  league === 'EPL' ? EPL_LETTERS[t.name] : (NBA_LETTERS[t.letters] ?? t.letters.toLowerCase())

const localDay = (kickoff: number, timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(kickoff * 1000)

/** The match's address on the prediction markets, or null for a team we don't know. */
export function marketMatch(m: Match): string | null {
  const home = letters(m.league, m.home), away = letters(m.league, m.away)
  if (!home || !away) return null
  return m.league === 'EPL'
    ? `epl-${home}-${away}-${localDay(m.kickoff, 'Europe/London')}`
    : `nba-${away}-${home}-${localDay(m.kickoff, 'America/New_York')}`
}

/** The address of the market that prices this bet. */
export function marketFor(b: MatchBet, m: Match): string | null {
  const match = marketMatch(m)
  if (!match) return null
  const line = 'line' in b ? b.line.replace('.', 'pt') : ''
  switch (b.kind) {
    case 'win':
      if (m.league === 'NBA') return match
      return `${match}-${b.side === 'draw' ? 'draw' : letters(m.league, m[b.side])}`
    case 'half': return `${match}-halftime-result-${b.side}`
    case 'by': return `${match}-spread-${b.side}-${line}`
    case 'both': return `${match}-btts`
    case 'over':
      if (b.what === 'corners') return `${match}-corners-${b.of === 'match' ? 'total' : `team-${b.of}`}-${line}`
      if (b.of === 'half') return `${match}-first-half-total-${line}`
      return b.of === 'match' ? `${match}-total-${line}` : `${match}-team-total-${b.of}-${line}`
  }
}

/** The outcome of that market that means "Yes" for this bet. */
export function yesOutcome(b: MatchBet, m: Match): string {
  if (b.kind === 'over') return 'Over'
  if (b.kind === 'by' || (b.kind === 'win' && m.league === 'NBA')) return m[b.side as Side].name
  return 'Yes'
}

/** Works out from a market's own question which bet it is about, if any. */
export function readQuestion(q: string, m: Match): MatchBet | null {
  const side = (name: string): Side | null => {
    const home = sameTeam(name, m.home.name), away = sameTeam(name, m.away.name)
    return home === away ? null : home ? 'home' : 'away'
  }
  const about = (title: string) => {
    const [a, b, more] = title.split(' vs. ')
    return !more && !!a && !!b && !!side(a) && !!side(b) && side(a) !== side(b)
  }
  const one = (name: string, make: (s: Side) => MatchBet) => { const s = side(name); return s && make(s) }
  let x: RegExpExecArray | null
  if ((x = /^Will (.+) win on \d{4}-\d\d-\d\d\?$/.exec(q))) return one(x[1], (s) => ({ kind: 'win', side: s }))
  if ((x = /^Will (.+) end in a draw\?$/.exec(q))) return about(x[1]) ? { kind: 'win', side: 'draw' } : null
  if ((x = /^(.+) leading at halftime\?$/.exec(q))) return one(x[1], (s) => ({ kind: 'half', side: s }))
  if ((x = /^Spread: (.+) \(-(\d+\.5)\)$/.exec(q))) return one(x[1], (s) => ({ kind: 'by', side: s, line: x![2] }))
  const [title, rest] = q.split(': ')
  if (!about(title)) return null
  if (rest === undefined) return m.league === 'NBA' ? { kind: 'win', side: 'home' } : null
  if (rest === 'Both Teams to Score') return { kind: 'both' }
  const what = m.league === 'NBA' ? 'points' : 'goals'
  if ((x = /^O\/U (\d+\.5)$/.exec(rest))) return { kind: 'over', what, of: 'match', line: x[1] }
  if ((x = /^1st Half O\/U (\d+\.5)$/.exec(rest))) return { kind: 'over', what, of: 'half', line: x[1] }
  if ((x = /^O\/U (\d+\.5) Total Corners$/.exec(rest))) return { kind: 'over', what: 'corners', of: 'match', line: x[1] }
  if ((x = /^(.+) O\/U (\d+\.5)( Corners)?$/.exec(rest))) return one(x[1], (s) => ({ kind: 'over', what: x![3] ? 'corners' : what, of: s, line: x![2] }))
  return null
}
