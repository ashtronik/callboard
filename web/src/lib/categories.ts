import type { Market } from './chain'

/**
 * Market categories. A category is just a label on a market (a Soroban
 * Symbol), so adding one here needs no contract or layout change.
 */
export const CATEGORIES = ['Politics', 'Sports', 'Crypto', 'AI', 'Tech', 'Business', 'Culture', 'World', 'Stellar'] as const

export type Category = (typeof CATEGORIES)[number]

export function categoryOf(m: Market): string {
  return String(m.category)
}
