// Works out how a finished match decides each bet, from two sources that know
// nothing of each other: ESPN's final numbers, and how the market that priced
// the bet paid out. A bet gets a result only when both say the same.
import { sameTeam } from '../../estimate/index.mjs'
import { marketFor, pickOf, readQuestion, yesOutcome, type Bet, type MatchBet, type Side } from './bets.js'
import type { Event, Match } from './match.js'
import { isFootball } from '../src/lib/liveRules.js'
import type { PlayerLines, PlayerSummary } from './playerResults.js'

export type Result = 'Yes' | 'No'
type Count = Record<Side, number>

/** The final numbers of a match. Null for anything ESPN did not give. */
export interface Final { score: Count; corners: Count | null; half: Count | null; players: PlayerLines | null }

/** How ESPN names a match played to the end. Anything else is not a result. */
const played = (m: Match) => (isFootball(m.league) ? 'STATUS_FULL_TIME' : 'STATUS_FINAL')

const SIDES = ['home', 'away'] as const
/** A missing number must never be read as 0. */
const whole = (v: unknown) => (typeof v === 'string' && /^\d{1,3}$/.test(v) ? Number(v) : null)

function count(read: (s: Side) => unknown): Count | null {
  const [home, away] = SIDES.map((s) => whole(read(s)))
  return home === null || away === null ? null : { home, away }
}

/** Reads ESPN's answer for one match. Null unless it was played to the end. */
export function readFinal(match: Match, e: Event): Final | null {
  const type = e.status?.type
  if (e.id !== match.eventId || type?.state !== 'post' || type.completed !== true || type.name !== played(match)) return null
  const team = (s: Side) => e.competitions?.[0]?.competitors?.find((c) => c.homeAway === s)
  const score = count((s) => team(s)?.score)
  // Basketball always has a winner, so a level score means it isn't final.
  if (!score || (match.league === 'NBA' && score.home === score.away)) return null
  return { score, corners: count((s) => team(s)?.statistics?.find((x) => x.name === 'wonCorners')?.displayValue), half: null, players: null }
}

export interface Summary extends Omit<PlayerSummary, 'header'> {
  header?: { id?: string; competitions?: { competitors?: { homeAway?: string; linescores?: { displayValue?: string }[] }[] }[] }
}

/** Goals in the first half, only when both halves add up to the final score. */
export function readHalf(match: Match, score: Count, s: Summary): Count | null {
  if (s.header?.id !== match.eventId) return null
  const goals = (side: Side) => s.header?.competitions?.[0]?.competitors?.find((c) => c.homeAway === side)?.linescores ?? []
  const [first, second] = [0, 1].map((i) => count((side) => goals(side)[i]?.displayValue))
  if (!first || !second || SIDES.some((x) => first[x] + second[x] !== score[x])) return null
  return first
}

/** True for bets that need more than the final score: the half, or players. */
export const needsMore = (b: Bet) => b.kind === 'player' || b.kind === 'half' || (b.kind === 'over' && b.of === 'half')

/** What ESPN's numbers say. Null when the number it needs is missing. */
export function fromNumbers(b: MatchBet, f: Final): Result | null {
  const yes = (v: boolean): Result => (v ? 'Yes' : 'No')
  const lead = (c: Count, s: Side) => c[s] - c[s === 'home' ? 'away' : 'home']
  switch (b.kind) {
    case 'win': return yes(b.side === 'draw' ? f.score.home === f.score.away : lead(f.score, b.side) > 0)
    case 'half': return f.half && yes(lead(f.half, b.side) > 0)
    case 'by': return yes(lead(f.score, b.side) > Number(b.line))
    case 'both': return yes(f.score.home > 0 && f.score.away > 0)
    case 'over': {
      const c = b.what === 'corners' ? f.corners : b.of === 'half' ? f.half : f.score
      if (!c) return null
      return yes((b.of === 'home' || b.of === 'away' ? c[b.of] : c.home + c.away) > Number(b.line))
    }
  }
}

export interface SettledMarket { slug?: string; question?: string; outcomes?: string[]; outcomePrices?: number[]; resolved?: boolean; closed?: boolean }

/** How the bet's own market paid out. Null until it has, or if it split 50/50. */
export function fromMarket(b: MatchBet, match: Match, m: SettledMarket): Result | null {
  if (!m.resolved || !m.closed || m.slug !== marketFor(b, match)) return null
  const about = readQuestion(m.question ?? '', match)
  if (!about || pickOf(about) !== pickOf(b)) return null
  const named = (m.outcomes ?? []).map((o) => sameTeam(o, yesOutcome(b, match)))
  const [first, second] = m.outcomePrices ?? []
  if (named.length !== 2 || named[0] === named[1] || m.outcomePrices?.length !== 2) return null
  if (!((first === 1 && second === 0) || (first === 0 && second === 1))) return null
  return named[first === 1 ? 0 : 1] ? 'Yes' : 'No'
}
