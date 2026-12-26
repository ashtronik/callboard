// How often people are right, from every finished bet. The server works it out
// from the contract, which never forgets a bet.
import { ApiError } from './account'
import type { Sent } from './bets'

export interface LastBet {
  id: bigint; question: string; about: 'match' | 'player'
  right: boolean
  /** The side kept to the end and what a share cost, in hundredths of a cent. Null when it was sold early. */
  held: { yes: boolean; price: number; won: boolean } | null
  spent: bigint; received: bigint
}
type Count = { done: number; right: number }
export interface TrackRecord extends Count {
  who: string
  spent: bigint; received: bigint
  by: { match: Count; player: Count }
  held: { done: number; won: number; expected: number }
  last: LastBet[]
}

/** Finished bets it takes to get a rank: a few lucky ones prove nothing. */
export const TO_RANK = 10

export const profitOf = (r: Pick<TrackRecord, 'spent' | 'received'>) => r.received - r.spent
/** Whole percent, and 0 for nobody. */
export const share = ({ done, right }: Count) => (done ? Math.round((right / done) * 100) : 0)

export const readRecord = (r: Sent<TrackRecord>): TrackRecord => ({
  ...r, spent: BigInt(r.spent), received: BigInt(r.received),
  last: r.last.map((b) => ({ ...b, id: BigInt(b.id), spent: BigInt(b.spent), received: BigInt(b.received) })),
})
/** `bet`: all the money bet on matches and players so far. */
export interface Records { people: TrackRecord[]; bet: bigint }
export async function loadRecords(): Promise<Records> {
  const res = await fetch('/api/live?record', { signal: AbortSignal.timeout(30_000) })
  if (!res.ok) throw new ApiError('The record could not be read.', res.status)
  const sent = (await res.json()) as Sent<Records>
  return { people: sent.people.map(readRecord), bet: BigInt(sent.bet) }
}

const bigger = (a: bigint, b: bigint) => (a === b ? 0 : a > b ? -1 : 1)
/** Those with enough finished bets, best first, and everyone else by how far they got. */
export function rank(people: TrackRecord[]): { ranked: TrackRecord[]; rest: TrackRecord[] } {
  return {
    ranked: people.filter((p) => p.done >= TO_RANK).sort((a, b) => b.right / b.done - a.right / a.done || b.done - a.done || bigger(profitOf(a), profitOf(b))),
    rest: people.filter((p) => p.done < TO_RANK).sort((a, b) => b.done - a.done || b.right - a.right || bigger(profitOf(a), profitOf(b))),
  }
}

/** Kept bets against what their prices promised. Null with too few to say anything. */
export function against(r: TrackRecord): string | null {
  const { done, won, expected } = r.held
  if (done < 3) return null
  const n = Math.round(expected)
  return `Of the ${done} bets kept to the end, ${won} won. The prices paid said about ${n}.`
}
