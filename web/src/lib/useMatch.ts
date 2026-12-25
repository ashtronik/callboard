// One match that stays fresh while somebody looks at it, and a clock.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError } from './account'
import { loadMatch, loadPlayers, withPlayers, type Match, type PlayerBets } from './bets'

const EVERY = 15_000

/** The time now in milliseconds, read again every `ms`. */
export function useNow(ms = 1_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

export interface Seed { match: Match; at: number; ahead: number }
export interface Fresh {
  match: Match | null
  /** When the prices were made, and how far the server's clock is ahead. */
  at: number
  ahead: number
  /** `missing`: no such match. `down`: it could not be read, and we keep asking. */
  problem: 'missing' | 'down' | null
  reload: () => void
}

/** Starts from what the page already knows, then asks again every 15 seconds and when the tab comes back. */
export function useMatch(id: string, seed?: Seed, players = false): Fresh {
  const [read, setRead] = useState<Seed | null>(seed ?? null)
  const [extra, setExtra] = useState<PlayerBets | null>(null)
  const [problem, setProblem] = useState<Fresh['problem']>(null)
  const asking = useRef(false), alive = useRef(true)

  const reload = useCallback(async () => {
    if (asking.current) return
    asking.current = true
    try {
      const { data, at, ahead } = await loadMatch(id)
      if (!alive.current) return
      // A shared answer can be older than the one already on screen.
      setRead((old) => (old && old.at > at ? old : { match: data, at, ahead }))
      setProblem(null)
    } catch (e) {
      if (alive.current) setProblem(e instanceof ApiError && e.status === 404 ? 'missing' : 'down')
    } finally {
      asking.current = false
    }
  }, [id])

  useEffect(() => {
    alive.current = true
    reload()
    const again = () => { if (!document.hidden) reload() }
    const t = setInterval(again, EVERY)
    document.addEventListener('visibilitychange', again)
    window.addEventListener('online', again)
    return () => {
      alive.current = false
      clearInterval(t)
      document.removeEventListener('visibilitychange', again)
      window.removeEventListener('online', again)
    }
  }, [reload])

  // Player prices are shared for hours, so they are asked for once.
  useEffect(() => {
    if (!players) return
    let here = true
    loadPlayers(id).then((a) => { if (here) setExtra(a.data) }, () => { if (here) setExtra({ bets: [], pricesDown: true }) })
    return () => { here = false }
  }, [id, players])

  const match = useMemo(() => read && withPlayers(read.match, extra), [read, extra])
  return { match, at: read?.at ?? 0, ahead: read?.ahead ?? 0, problem, reload }
}
