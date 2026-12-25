// What each player did in a finished match, counted twice from two records
// ESPN keeps: the table of player numbers, and the list of what happened. For
// shots on target, which are not in that list, the team's total is the check.
// Measured Dec 25, 2026: the two agree on every one of 6,399 football player
// entries (160 matches) and on 3,622 of 3,632 basketball numbers (42 matches).
import { STATS, type PlayerBet, type Side, type Stat } from './bets.js'
import type { Match } from './match.js'

type Counts = Partial<Record<Stat, number>>
/** One player's match. A number that is missing was not given, never 0. */
export interface PlayerLine { played: boolean; table: Counts; events: Counts }
export type PlayerLines = Map<string, PlayerLine>

interface Stats { name?: string; value?: number }
interface Play {
  type?: { text?: string }
  text?: string
  scoringPlay?: boolean
  scoreValue?: number
  shootout?: boolean
  participants?: { athlete?: { id?: string } }[]
}
export interface PlayerSummary {
  header?: { id?: string }
  rosters?: { homeAway?: string; team?: { id?: string }; roster?: { athlete?: { id?: string }; starter?: boolean; subbedIn?: boolean; stats?: Stats[] }[] }[]
  keyEvents?: Play[]
  plays?: Play[]
  boxscore?: {
    teams?: { team?: { id?: string }; statistics?: { name?: string; displayValue?: string }[] }[]
    players?: { team?: { id?: string }; statistics?: { names?: string[]; athletes?: { athlete?: { id?: string }; didNotPlay?: boolean; stats?: string[] }[] }[] }[]
  }
}

const SIDES = ['home', 'away'] as const
const sum = (list: (number | undefined)[]) => list.reduce((a: number, b) => a + (b ?? NaN), 0)

/** Counts things per player out of the list of events. */
function counter() {
  const found = new Map<string, Counts>()
  return {
    add(id: string | undefined, stat: Stat, by = 1) {
      if (!id) return
      const c = found.get(id) ?? {}
      c[stat] = (c[stat] ?? 0) + by
      found.set(id, c)
    },
    of: (id: string, stats: readonly Stat[]): Counts => Object.fromEntries(stats.map((s) => [s, found.get(id)?.[s] ?? 0])),
    ids: () => [...found.keys()],
  }
}

function football(match: Match, score: Record<Side, number>, s: PlayerSummary): PlayerLines | null {
  const out: PlayerLines = new Map()
  const events = counter()
  const own: Record<string, number> = {}
  for (const e of s.keyEvents ?? []) {
    const what = e.type?.text ?? '', [first, second] = (e.participants ?? []).map((p) => p.athlete?.id)
    if (e.scoringPlay && !e.shootout) {
      if (/own/i.test(what)) own[first ?? ''] = (own[first ?? ''] ?? 0) + 1
      else { events.add(first, 'goals'); events.add(second, 'assists') }
    }
    if (/card/i.test(what)) events.add(first, 'cards')
  }
  const goals: Record<Side, number> = { home: 0, away: 0 }
  for (const side of SIDES) {
    const team = s.rosters?.find((r) => r.homeAway === side)
    const players = team?.roster ?? []
    if (team?.team?.id !== match[side].id || players.filter((p) => p.starter).length !== 11) return null
    const total = s.boxscore?.teams?.find((t) => t.team?.id === match[side].id)?.statistics?.find((x) => x.name === 'shotsOnTarget')?.displayValue
    const shots: PlayerLine[] = []
    for (const p of players) {
      const id = p.athlete?.id
      if (!id) return null
      const played = p.starter === true || p.subbedIn === true
      const stat = (name: string) => p.stats?.find((x) => x.name === name)?.value
      const cards = sum([stat('yellowCards'), stat('redCards')])
      const table: Counts = played ? { goals: stat('totalGoals'), assists: stat('goalAssists'), shots: stat('shotsOnTarget'), cards } : {}
      const line = { played, table, events: events.of(id, ['goals', 'assists', 'cards']) }
      out.set(id, line)
      if (played) {
        shots.push(line)
        goals[side] += table.goals ?? NaN
        goals[side === 'home' ? 'away' : 'home'] += own[id] ?? 0
      }
    }
    // Shots count as checked only when the players add up to the team.
    if (/^\d+$/.test(total ?? '') && sum(shots.map((p) => p.table.shots)) === Number(total))
      for (const p of shots) p.events.shots = p.table.shots
  }
  // Every goal has to belong to somebody, or a scorer is still missing.
  return SIDES.every((x) => goals[x] === score[x]) ? out : null
}

function basketball(match: Match, score: Record<Side, number>, s: PlayerSummary): PlayerLines | null {
  const out: PlayerLines = new Map()
  const events = counter()
  for (const p of s.plays ?? []) {
    const [first, second] = (p.participants ?? []).map((x) => x.athlete?.id)
    if (p.scoringPlay) {
      events.add(first, 'points', p.scoreValue)
      if (p.scoreValue === 3) events.add(first, 'threes')
      if (/ assists\)/.test(p.text ?? '')) events.add(second, 'assists')
    }
    if (/rebound/i.test(p.type?.text ?? '')) events.add(first, 'rebounds')
  }
  if (!events.ids().length) return null
  for (const side of SIDES) {
    const box = s.boxscore?.players?.find((t) => t.team?.id === match[side].id)?.statistics?.[0]
    let points = 0, playing = 0
    for (const a of box?.athletes ?? []) {
      const id = a.athlete?.id
      if (!id) return null
      const played = !a.didNotPlay && !!a.stats?.length
      const read = (name: string) => {
        const text = /^(\d+)(-\d+)?$/.exec(a.stats?.[box?.names?.indexOf(name) ?? -1] ?? '')
        return text ? Number(text[1]) : undefined
      }
      const table: Counts = played ? { points: read('PTS'), rebounds: read('REB'), assists: read('AST'), threes: read('3PT') } : {}
      out.set(id, { played, table, events: events.of(id, STATS.NBA) })
      if (played) { playing++; points += table.points ?? NaN }
    }
    if (playing < 5 || points !== score[side]) return null
  }
  return out
}

/** Null when ESPN's answer is incomplete or doesn't add up to the score. */
export function readPlayerLines(match: Match, score: Record<Side, number>, s: PlayerSummary): PlayerLines | null {
  if (s.header?.id !== match.eventId) return null
  return match.league === 'NBA' ? basketball(match, score, s) : football(match, score, s)
}

type Answer = 'Yes' | 'No' | 'Void' | null

/** What each record says about a bet. Someone who never played calls it off. */
export function playerAnswers(b: PlayerBet, lines: PlayerLines | null): { table: Answer; events: Answer } {
  if (!lines) return { table: null, events: null }
  const line = lines.get(b.id)
  if (!line?.played) {
    // A card can be shown on the bench; anything else means he did play.
    const did = Object.entries(line?.events ?? {}).some(([stat, n]) => stat !== 'cards' && n > 0)
    return { table: 'Void', events: did ? null : 'Void' }
  }
  const over = (n: number | undefined): Answer => (n === undefined || Number.isNaN(n) ? null : n > Number(b.line) ? 'Yes' : 'No')
  return { table: over(line.table[b.stat]), events: over(line.events[b.stat]) }
}
