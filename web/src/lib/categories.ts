import type { Market } from './chain'

export const CATEGORIES = ['Sports', 'Crypto', 'Stellar', 'Tech', 'Culture', 'World'] as const

export const CATEGORY_COLOR: Record<string, string> = {
  Sports: '#2f6bff', Crypto: '#ff8a00', Stellar: '#7b5cff', Tech: '#00b3a4', Culture: '#ff4f8b', World: '#1fa84f',
}

export function categoryOf(m: Market): string {
  return String(m.category)
}
