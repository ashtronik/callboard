// The match list, or one match, kept fresh while somebody looks at it; what a
// person holds; and a clock.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError } from './account'
import { loadMatch, loadMatches, loadPlayers, loadPrice, MAX_AGE, ownPriced, withPlayers, withPrices, type Answer, type Match, type OwnPrices, type PlayerBets } from './bets'
import { loadFound, loadHeld, rowsFrom, type Found, type Held, type HeldRow } from './held'

const EVERY = 15_000
/** A shared answer can be old while the server makes a new one, and a failure is often a short one. Both are asked for again this soon, then at the normal pace. */
const SOON = [2_000, 4_000, 8_000]
/** The price of a bet somebody is looking at during play is asked for this often. */
const PRICE_EVERY = 10_000
/** Enough for the bet on screen and those a person holds on one match. */
const MAX_OWN = 6
/** Player prices that could not be read are asked for again after this long. */
const PLAYERS_AGAIN = 60_000

/** The time now in milliseconds, read again every `ms`. */
export function useNow(ms = 1_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

/** Runs `again` every `ms`, and at once when the tab or the connection comes back. Not while the tab is hidden. */
function useAgain(again: () => void, ms: number) {
  useEffect(() => {
    const go = () => { if (!document.hidden) again() }
    const t = setInterval(go, ms)
    document.addEventListener('visibilitychange', go)
    window.addEventListener('online', go)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', go)
      window.removeEventListener('online', go)
    }
  }, [again, ms])
}

/** `missing`: there is no such thing. `down`: it could not be read, and we keep asking. */
export type Problem = 'missing' | 'down' | null

/** Written once here: a function written as a default is a new one on every draw, and the page then asks without a pause. */
const always = () => true
/** `load` and `isWhole` must stay the same functions for as long as the same thing is wanted. An answer with a part missing is asked for again soon. */
function useAnswer<T>(load: () => Promise<Answer<T>>, seed?: Answer<T>, isWhole: (data: T) => boolean = always): { read: Answer<T> | null; problem: Problem; reload: () => void } {
  const [read, setRead] = useState<Answer<T> | null>(seed ?? null)
  const [problem, setProblem] = useState<Problem>(null)
  const asking = useRef(false), alive = useRef(true), tries = useRef(0), soon = useRef(0)

  const reload = useCallback(async function ask() {
    if (asking.current) return
    asking.current = true
    const again = () => {
      if (tries.current >= SOON.length) return
      clearTimeout(soon.current)
      soon.current = window.setTimeout(ask, SOON[tries.current++])
    }
    try {
      const got = await load()
      if (!alive.current) return
      // A shared answer can be older than the one already on screen.
      setRead((old) => (old && old.at > got.at ? old : got))
      setProblem(null)
      if (Date.now() + got.ahead - got.at <= MAX_AGE && isWhole(got.data)) tries.current = 0
      else again()
    } catch (e) {
      if (!alive.current) return
      const missing = e instanceof ApiError && e.status === 404
      setProblem(missing ? 'missing' : 'down')
      if (!missing) again()
    } finally {
      asking.current = false
    }
  }, [load, isWhole])

  useEffect(() => {
    alive.current = true
    reload()
    return () => { alive.current = false; clearTimeout(soon.current) }
  }, [reload])
  useAgain(reload, EVERY)
  return { read, problem, reload }
}

/** The prices of these bets, each read on its own for as long as they are asked for. */
function usePrices(id: string, picks: string): { own: OwnPrices; again: () => void } {
  const [got, setGot] = useState<{ of: string; own: OwnPrices }>({ of: id, own: {} })
  const again = useCallback(() => {
    for (const pick of picks ? picks.split(',') : []) {
      const keep = (price: OwnPrices[string]['price'], at: number) => setGot((g) => {
        const own = g.of === id ? g.own : {}, old = own[pick]
        return old?.price && price && old.at > at ? g : { of: id, own: { ...own, [pick]: { price, at } } }
      })
      loadPrice(id, pick).then((a) => keep(a.data, a.at), (e: unknown) => {
        // Any other failure leaves the last price, which soon counts as too old to use.
        if (e instanceof ApiError && e.code === 'no_price') keep(null, Date.now())
      })
    }
  }, [id, picks])
  useEffect(() => { again() }, [again])
  useAgain(again, PRICE_EVERY)
  return { own: got.of === id ? got.own : {}, again }
}

const hasPrices = (m: Match) => !m.pricesDown

export interface Seed { match: Match; at: number; ahead: number }
export interface Fresh {
  match: Match | null
  /** When the prices were made, and how far the server's clock is ahead. */
  at: number
  ahead: number
  problem: Problem
  /** Player bets come a moment after the match. `none`: not asked for, or closed because play has started. */
  players: 'none' | 'loading' | 'ready' | 'down'
  /** When the price of this bet was made. 0 while a bet in play waits for its own price. */
  atOf: (pick: string) => number
  reload: () => void
}

/**
 * Starts from what the page already knows, then asks again every 15 seconds and
 * when the tab comes back. `picks`: the bets somebody is looking at or holds.
 */
export function useMatch(id: string, seed?: Seed, players = false, picks: string[] = []): Fresh {
  const load = useCallback(() => loadMatch(id), [id])
  const { read, problem, reload } = useAnswer(load, seed && { data: seed.match, at: seed.at, ahead: seed.ahead }, hasPrices)
  const [extra, setExtra] = useState<PlayerBets | null>(null)

  // Player prices are shared for hours and cost credits, so they are asked for once, and only while they can be bet on.
  const wanted = players && read?.data.state === 'pre' && read.at < read.data.kickoff * 1000
  const down = !!extra?.pricesDown
  useEffect(() => {
    if (!wanted) return
    let here = true
    const ask = () => loadPlayers(id).then((a) => { if (here) setExtra(a.data) }, () => { if (here) setExtra({ bets: [], pricesDown: true }) })
    if (!down) { ask(); return () => { here = false } }
    const t = setInterval(ask, PLAYERS_AGAIN)
    return () => { here = false; clearInterval(t) }
  }, [id, wanted, down])

  const now = useNow(5_000) + (read?.ahead ?? 0)
  const wantOwn = (pick: string) => !!read && ownPriced(read.data, pick, now)
  const { own, again } = usePrices(id, [...new Set(picks)].filter((p) => wantOwn(p) && read?.data.bets.some((b) => b.pick === p && b.status === 'open')).slice(0, MAX_OWN).join(','))
  const match = useMemo(() => read && withPrices(withPlayers(read.data, extra), own), [read, extra, own])
  return {
    match, at: read?.at ?? 0, ahead: read?.ahead ?? 0, problem,
    atOf: (pick) => (wantOwn(pick) ? own[pick]?.at ?? 0 : read?.at ?? 0),
    reload: () => { reload(); again() },
    players: !wanted ? 'none' : !extra ? 'loading' : extra.pricesDown && !extra.bets.length ? 'down' : 'ready',
  }
}

export interface FreshList { matches: Match[] | null; at: number; ahead: number; problem: Problem; reload: () => void }
/** The last list, so that going back to it shows it at once, in the same place. */
let lastList: Answer<Match[]> | undefined
const loadList = async () => (lastList = await loadMatches())
/** The matches already loaded, without asking for them. */
export const matchesSoFar = (): Match[] => lastList?.data ?? []

/** The list for one question: the one on screen if it is new enough, else a new one. After a failure, the last one. */
export async function freshList(): Promise<Answer<Match[]> | null> {
  if (lastList && Date.now() + lastList.ahead - lastList.at < EVERY) return lastList
  return loadList().catch(() => lastList ?? null)
}
/** Every match, with who can win it. */
export function useMatches(): FreshList {
  const { read, problem, reload } = useAnswer(loadList, lastList)
  return { matches: read?.data ?? null, at: read?.at ?? 0, ahead: read?.ahead ?? 0, problem, reload }
}

/** A new bet shows on Stellar's servers a few seconds after it went through. */
const AFTER_A_BET = [0, 4_000, 10_000]

export interface FreshHeld {
  /** Null until it has been read. */
  held: Held[] | null
  down: boolean
  /** Call after buying or selling. */
  changed: () => void
}
/** What this address holds. Nothing of the last account is left on screen after another one signs in. */
export function useHeld(address: string | null): FreshHeld {
  const [got, setGot] = useState<{ who: string; held: Held[] | null; down: boolean } | null>(null)
  const latest = useRef(0)
  const read = useCallback(async () => {
    if (!address) return
    const mine = ++latest.current
    try {
      const held = await loadHeld(address)
      if (mine === latest.current) setGot({ who: address, held, down: false })
    } catch {
      if (mine === latest.current) setGot((old) => ({ who: address, held: old?.who === address ? old.held : null, down: true }))
    }
  }, [address])
  useEffect(() => { read() }, [read])
  useAgain(read, 30_000)
  const changed = useCallback(() => { for (const ms of AFTER_A_BET) setTimeout(read, ms) }, [read])
  const mine = got && got.who === address ? got : null
  return { held: mine?.held ?? null, down: mine?.down ?? false, changed }
}

export interface FreshRows {
  /** Null until it is known what somebody holds. */
  rows: HeldRow[] | null
  /** Some prices could not be read. `at` is when the oldest one shown was made. */
  problem: Problem
  at: number
  now: number
  /** What the buy card starts from. */
  seed: (match: string) => Seed | undefined
  reload: () => void
}
/** Every held bet with its price, asked for again as long as it runs. */
export function useRows(held: Held[] | null): FreshRows {
  const [found, setFound] = useState<Map<string, Found>>(() => new Map())
  const last = useRef(found), latest = useRef(0), asking = useRef<Held[] | null>(null)
  const reload = useCallback(async () => {
    // A slow answer is waited for, unless somebody's bets changed meanwhile.
    if (!held || asking.current === held) return
    asking.current = held
    const mine = ++latest.current, got = await loadFound(held, Date.now(), last.current)
    if (mine !== latest.current) return
    asking.current = null
    setFound(last.current = got)
  }, [held])
  useEffect(() => { reload(); return () => { latest.current++; asking.current = null } }, [reload])
  useAgain(reload, PRICE_EVERY)
  const all = [...found.values()], now = useNow() + Math.max(0, ...all.map((f) => f.ahead))
  const seed = (id: string) => { const f = found.get(id); return f?.match ? { match: withPrices(withPlayers(f.match, f.players), f.own), at: f.at, ahead: f.ahead } : undefined }
  return { rows: held && rowsFrom(held, found, now), problem: all.some((f) => f.failed) ? 'down' : null, at: Math.min(now, ...all.filter((f) => f.match).map((f) => f.at)), now, seed, reload }
}
