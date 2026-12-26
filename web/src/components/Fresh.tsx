// What a page says when its prices can't be kept up to date.
import type { Problem } from '../lib/useMatch'
import { clockTime } from '../lib/heldWords'
import { MAX_AGE } from '../lib/bets'

/** Nothing while all is well. Buttons close by themselves when prices are over a minute old; this says why. */
export function StaleNote({ problem, at, now }: { problem: Problem; at: number; now: number }) {
  if (problem !== 'down' || now - at <= MAX_AGE) return null
  return (
    <p role="status" className="rounded-xl border border-border bg-card px-4 py-3 text-[14px] text-text-2">
      {navigator.onLine ? 'New prices can’t be read right now.' : 'You are offline.'} These are from {clockTime(at / 1000, now)}. We keep trying.
    </p>
  )
}

/** Instead of a page that could not be read at all. */
export function CantRead({ what }: { what: string }) {
  return (
    <p role="status" className="rounded-xl border border-dashed border-border p-10 text-center text-text-2">
      {navigator.onLine ? `${what} can’t be read right now.` : 'You are offline.'} We keep trying.
    </p>
  )
}
