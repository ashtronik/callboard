import { useSyncExternalStore } from 'react'

const LG = '(min-width: 1024px)'
/** True on wide screens, where the form sits in the side column. Only one form is drawn. */
export function useWide() {
  return useSyncExternalStore(
    (cb) => { const q = window.matchMedia(LG); q.addEventListener('change', cb); return () => q.removeEventListener('change', cb) },
    () => window.matchMedia(LG).matches,
  )
}
