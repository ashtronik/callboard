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
import { isFootball, isTwoWay } from '../src/lib/liveRules.js'

export type Side = 'home' | 'away'
export type Stat = 'goals' | 'assists' | 'shots' | 'cards' | 'points' | 'rebounds' | 'threes'
/** What can be bet on a player, in the order it is shown. Nothing in a league whose player prices we don't buy. */
export const STATS: Record<League, readonly Stat[]> = {
  EPL: ['goals', 'assists', 'shots', 'cards'],
  LAL: [], SEA: [], ELC: [], FL1: [],
  NBA: ['points', 'rebounds', 'assists', 'threes'],
  NFL: [],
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
  const football = isFootball(league)
  // One basketball or NFL market covers both teams: "No" on the home team is the away team.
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

/**
 * Letters and full name used on the markets, by ESPN's team name. Every one was
 * read from a real match (Dec 27, 2026). Names must be exactly these, because
 * clubs share words: "RCD Espanyol de Barcelona", "FC Internazionale Milano".
 */
const CLUBS: Partial<Record<League, Record<string, readonly [letters: string, name: string]>>> = {
  LAL: {
    Alavés: ['ala', 'Deportivo Alavés'], 'Athletic Club': ['bil', 'Athletic Club'], 'Atlético Madrid': ['mad', 'Club Atlético de Madrid'],
    Barcelona: ['bar', 'FC Barcelona'], 'Celta Vigo': ['cel', 'RC Celta de Vigo'], Deportivo: ['dep', 'RC Deportivo A Coruña'],
    Elche: ['elc', 'Elche CF'], Espanyol: ['esp', 'RCD Espanyol de Barcelona'], Getafe: ['get', 'Getafe CF'],
    Levante: ['lev', 'Levante UD'], Málaga: ['mala', 'Málaga CF'], Osasuna: ['osa', 'CA Osasuna'],
    'Racing Santander': ['rrc', 'Real Racing Club'], 'Rayo Vallecano': ['ray', 'Rayo Vallecano de Madrid'], 'Real Betis': ['bet', 'Real Betis Balompié'],
    'Real Madrid': ['rea', 'Real Madrid CF'], 'Real Sociedad': ['rso', 'Real Sociedad de Fútbol'], Sevilla: ['sev', 'Sevilla FC'],
    Valencia: ['val', 'Valencia CF'], Villarreal: ['vil', 'Villarreal CF'],
  },
  SEA: {
    'AC Milan': ['mil', 'AC Milan'], 'AS Roma': ['rom', 'AS Roma'], Atalanta: ['ata', 'Atalanta BC'],
    Bologna: ['bol', 'Bologna FC 1909'], Cagliari: ['cag', 'Cagliari Calcio'], Como: ['com', 'Como 1907'],
    Fiorentina: ['fio', 'ACF Fiorentina'], Frosinone: ['fro', 'Frosinone Calcio'], Genoa: ['gen', 'Genoa CFC'],
    Internazionale: ['int', 'FC Internazionale Milano'], Juventus: ['juv', 'Juventus FC'], Lazio: ['laz', 'SS Lazio'],
    Lecce: ['lec', 'US Lecce'], Monza: ['mon', 'AC Monza'], Napoli: ['nap', 'SSC Napoli'],
    Parma: ['par', 'Parma Calcio 1913'], Sassuolo: ['sas', 'US Sassuolo Calcio'], Torino: ['tor', 'Torino FC'],
    Udinese: ['udi', 'Udinese Calcio'], Venezia: ['ven', 'Venezia FC'],
  },
  ELC: {
    'Birmingham City': ['bir', 'Birmingham City FC'], 'Blackburn Rovers': ['bbr', 'Blackburn Rovers FC'], 'Bolton Wanderers': ['bol', 'Bolton Wanderers FC'],
    'Bristol City': ['bri', 'Bristol City FC'], Burnley: ['bur', 'Burnley FC'], 'Cardiff City': ['car', 'Cardiff City FC'],
    'Charlton Athletic': ['cha', 'Charlton Athletic FC'], 'Derby County': ['der', 'Derby County FC'], 'Lincoln City': ['lin', 'Lincoln City FC'],
    Middlesbrough: ['mid', 'Middlesbrough FC'], Millwall: ['mil', 'Millwall FC'], 'Norwich City': ['nor', 'Norwich City FC'],
    Portsmouth: ['por', 'Portsmouth FC'], 'Preston North End': ['pne', 'Preston North End FC'], 'Queens Park Rangers': ['qpr', 'Queens Park Rangers FC'],
    'Sheffield United': ['she', 'Sheffield United FC'], Southampton: ['sot', 'Southampton FC'], 'Stoke City': ['sto', 'Stoke City FC'],
    'Swansea City': ['swa', 'Swansea City AFC'], Watford: ['wat', 'Watford FC'], 'West Bromwich Albion': ['wba', 'West Bromwich Albion FC'],
    'West Ham United': ['whu', 'West Ham United FC'], 'Wolverhampton Wanderers': ['wol', 'Wolverhampton Wanderers FC'], Wrexham: ['wre', 'Wrexham AFC'],
  },
  FL1: {
    'AJ Auxerre': ['aja', 'AJ Auxerre'], 'AS Monaco': ['asm', 'AS Monaco FC'], Angers: ['ang', 'Angers SCO'],
    Brest: ['sbr', 'Stade Brestois 29'], 'Le Havre AC': ['hac', 'Le Havre AC'], 'Le Mans': ['lmf', 'Le Mans FC'],
    Lens: ['rcl', 'Racing Club de Lens'], Lille: ['lil', 'Lille OSC'], Lorient: ['lor', 'FC Lorient'],
    Lyon: ['lyo', 'Olympique Lyonnais'], Marseille: ['olm', 'Olympique de Marseille'], Nice: ['ogc', 'OGC Nice'],
    'Paris FC': ['pfc', 'Paris FC'], 'Paris Saint-Germain': ['psg', 'Paris Saint-Germain FC'], 'Stade Rennais': ['ren', 'Stade Rennais FC 1901'],
    Strasbourg: ['str', 'RC Strasbourg Alsace'], Toulouse: ['tou', 'Toulouse FC'], Troyes: ['tro', 'ES Troyes AC'],
  },
  NFL: {
    'Arizona Cardinals': ['ari', 'Cardinals'], 'Atlanta Falcons': ['atl', 'Falcons'], 'Baltimore Ravens': ['bal', 'Ravens'],
    'Buffalo Bills': ['buf', 'Bills'], 'Carolina Panthers': ['car', 'Panthers'], 'Chicago Bears': ['chi', 'Bears'],
    'Cincinnati Bengals': ['cin', 'Bengals'], 'Cleveland Browns': ['cle', 'Browns'], 'Dallas Cowboys': ['dal', 'Cowboys'],
    'Denver Broncos': ['den', 'Broncos'], 'Detroit Lions': ['det', 'Lions'], 'Green Bay Packers': ['gb', 'Packers'],
    'Houston Texans': ['hou', 'Texans'], 'Indianapolis Colts': ['ind', 'Colts'], 'Jacksonville Jaguars': ['jax', 'Jaguars'],
    'Kansas City Chiefs': ['kc', 'Chiefs'], 'Las Vegas Raiders': ['lv', 'Raiders'], 'Los Angeles Chargers': ['lac', 'Chargers'],
    'Los Angeles Rams': ['la', 'Rams'], 'Miami Dolphins': ['mia', 'Dolphins'], 'Minnesota Vikings': ['min', 'Vikings'],
    'New England Patriots': ['ne', 'Patriots'], 'New Orleans Saints': ['no', 'Saints'], 'New York Giants': ['nyg', 'Giants'],
    'New York Jets': ['nyj', 'Jets'], 'Philadelphia Eagles': ['phi', 'Eagles'], 'Pittsburgh Steelers': ['pit', 'Steelers'],
    'San Francisco 49ers': ['sf', '49ers'], 'Seattle Seahawks': ['sea', 'Seahawks'], 'Tampa Bay Buccaneers': ['tb', 'Buccaneers'],
    'Tennessee Titans': ['ten', 'Titans'], 'Washington Commanders': ['was', 'Commanders'],
  },
}

const letters = (league: League, t: Team): string | undefined =>
  league === 'EPL' ? EPL_LETTERS[t.name] : league === 'NBA' ? (NBA_LETTERS[t.letters] ?? t.letters.toLowerCase()) : CLUBS[league]?.[t.name]?.[0]

/** The team's name on the markets. */
const marketName = (league: League, t: Team) => CLUBS[league]?.[t.name]?.[1] ?? t.name

const localDay = (kickoff: number, timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(kickoff * 1000)

/** The match's address on the prediction markets, or null for a team we don't know. */
export function marketMatch(m: Match): string | null {
  const home = letters(m.league, m.home), away = letters(m.league, m.away)
  if (!home || !away) return null
  return isFootball(m.league)
    ? `${m.league.toLowerCase()}-${home}-${away}-${localDay(m.kickoff, 'Europe/London')}`
    : `${m.league.toLowerCase()}-${away}-${home}-${localDay(m.kickoff, 'America/New_York')}`
}

/** The address of the market that prices this bet. */
export function marketFor(b: MatchBet, m: Match): string | null {
  const match = marketMatch(m)
  if (!match) return null
  const line = 'line' in b ? b.line.replace('.', 'pt') : ''
  switch (b.kind) {
    case 'win':
      if (isTwoWay(m.league)) return match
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
  if (b.kind === 'by' || (b.kind === 'win' && isTwoWay(m.league))) return marketName(m.league, m[b.side as Side])
  return 'Yes'
}

/** Works out from a market's own question which bet it is about, if any. */
export function readQuestion(q: string, m: Match): MatchBet | null {
  const side = (name: string): Side | null => {
    const same = (t: Team) => (CLUBS[m.league] ? name === marketName(m.league, t) : sameTeam(name, t.name))
    const home = same(m.home), away = same(m.away)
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
  if (rest === undefined) return isTwoWay(m.league) ? { kind: 'win', side: 'home' } : null
  if (rest === 'Both Teams to Score') return { kind: 'both' }
  const what = isTwoWay(m.league) ? 'points' : 'goals'
  if ((x = /^O\/U (\d+\.5)$/.exec(rest))) return { kind: 'over', what, of: 'match', line: x[1] }
  if ((x = /^1st Half O\/U (\d+\.5)$/.exec(rest))) return { kind: 'over', what, of: 'half', line: x[1] }
  if ((x = /^O\/U (\d+\.5) Total Corners$/.exec(rest))) return { kind: 'over', what: 'corners', of: 'match', line: x[1] }
  if ((x = /^(.+) O\/U (\d+\.5)( Corners)?$/.exec(rest))) return one(x[1], (s) => ({ kind: 'over', what: x![3] ? 'corners' : what, of: s, line: x![2] }))
  return null
}
