// What people did lately on one match, or one person did anywhere, newest first.
import { ApiError } from './account'
import type { Sent } from './bets'

export interface Did {
  /** A bet on a match, or a market somebody opened. They are numbered separately. */
  of: 'bet' | 'market'
  kind: 'trade' | 'paid'
  id: bigint; who: string; time: number; hash: string; question?: string
  amount: bigint
  /** Only for a trade. */
  buy?: boolean; yes?: boolean; shares?: bigint
}
export const readDid = (e: Sent<Did>): Did => ({ ...e, id: BigInt(e.id), amount: BigInt(e.amount), shares: e.shares === undefined ? undefined : BigInt(e.shares) })

async function read(query: string): Promise<Did[]> {
  const res = await fetch(`/api/live?${query}`, { signal: AbortSignal.timeout(30_000) })
  if (!res.ok) throw new ApiError('Activity could not be read.', res.status)
  return ((await res.json()) as { entries: Sent<Did>[] }).entries.map(readDid)
}
/** The latest things anybody did. */
export const loadLatest = () => read('history')
export const loadActivity = (match: string) => read(`trades=${match}`)

/** Everything these wallets did in the last week, newest first. Fails if one of them can't be read, so nothing is missing without a word. */
export async function loadMine(addresses: string[]): Promise<Did[]> {
  return (await Promise.all(addresses.map((a) => read(`history=${a}`)))).flat().sort((a, b) => b.time - a.time)
}
