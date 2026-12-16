import type { Market } from './chain'

/**
 * Market categories. A category is just a label on a market (a Soroban
 * Symbol), so adding one here needs no contract or layout change.
 */
export const CATEGORIES = ['Politics', 'Sports', 'Crypto', 'AI', 'Technology', 'Business', 'Culture', 'World', 'Stellar'] as const

export type Category = (typeof CATEGORIES)[number]

/** Older markets were labelled "Tech" on chain; show and filter them as Technology. */
const ALIASES: Record<string, string> = { Tech: 'Technology' }

export function categoryOf(m: Market): string {
  const c = String(m.category)
  return ALIASES[c] ?? c
}
