// What people did lately on one match, newest first.
import { ApiError } from './account'
import type { Sent } from './bets'

export interface Did {
  kind: 'trade' | 'paid'
  id: bigint; who: string; time: number; hash: string; question?: string
  amount: bigint
  /** Only for a trade. */
  buy?: boolean; yes?: boolean; shares?: bigint
}
export const readDid = (e: Sent<Did>): Did => ({ ...e, id: BigInt(e.id), amount: BigInt(e.amount), shares: e.shares === undefined ? undefined : BigInt(e.shares) })

export async function loadActivity(match: string): Promise<Did[]> {
  const res = await fetch(`/api/live?trades=${match}`, { signal: AbortSignal.timeout(30_000) })
  if (!res.ok) throw new ApiError('Activity could not be read.', res.status)
  return ((await res.json()) as { entries: Sent<Did>[] }).entries.map(readDid)
}
