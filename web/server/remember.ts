// Shares one answer between everyone who asks within a short time, so a busy
// page does not call an outside service once per visitor.
const kept = new Map<string, { until: number; value: Promise<unknown> }>()
const MAX_KEPT = 500

export function remember<T>(key: string, ms: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now()
  const hit = kept.get(key)
  if (hit && now <= hit.until) return hit.value as Promise<T>
  if (kept.size >= MAX_KEPT) for (const [k, v] of kept) if (now > v.until) kept.delete(k)
  const value = load()
  kept.set(key, { until: now + ms, value })
  // A failure is never remembered.
  value.catch(() => { if (kept.get(key)?.value === value) kept.delete(key) })
  return value
}

export const forget = (key: string) => kept.delete(key)

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Hands out turns spaced evenly, `perSecond` to a second. Never in bunches:
 * calls sent together arrive late together, on top of the next bunch.
 */
export function pacer(perSecond: number) {
  let next = 0
  return async () => {
    const now = Date.now()
    const at = Math.max(now, next)
    next = at + 1_000 / perSecond
    if (at > now) await wait(at - now)
  }
}

/** Like Promise.all over `items`, but only `size` at a time. */
export async function inGroups<T, R>(items: T[], size: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = []
  let next = 0
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await work(items[i])
    }
  }))
  return out
}
