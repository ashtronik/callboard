// What somebody holds: the state of each bet, what it is worth, and where to
// sell it. Portfolio and the assistant both use this, so they always agree.
import { isTwoWay } from './liveRules'
import { ApiError } from './account'
import { isPlayerBet, loadMatch, loadPlayers, loadPrice, moneyFor, ownPriced, phaseOf, stateOf, withPlayers, withPrices, type BetState, type BetStatus, type Match, type OwnPrices, type PlayerBets, type Sent } from './bets'
import { outcomeOf } from './chain'
import { displayQuestion } from './groups'
import { valueOf, type PositionRow } from './recent'

export interface Holding {
  yes: bigint; no: bigint
  /** What the shares still held cost. */
  cost_yes: bigint; cost_no: bigint
  /** Everything ever put in, and everything that came back. */
  spent: bigint; received: bigint
  /** The payout is done. `yes` and `no` still show what was held at the end. */
  paid: boolean
}
export interface Held {
  id: bigint; question: string; match: string | null; pick: string | null; status: BetStatus
  /** Unix seconds when the result was called, and how long it can still be corrected. */
  calledAt: bigint | null; hold: bigint
  holding: Holding
}

export const readHeld = (h: Sent<Held>): Held => ({
  ...h, id: BigInt(h.id), calledAt: h.calledAt === null ? null : BigInt(h.calledAt), hold: BigInt(h.hold),
  holding: {
    yes: BigInt(h.holding.yes), no: BigInt(h.holding.no), cost_yes: BigInt(h.holding.cost_yes), cost_no: BigInt(h.holding.cost_no),
    spent: BigInt(h.holding.spent), received: BigInt(h.holding.received), paid: h.holding.paid,
  },
})
export async function loadHeld(who: string): Promise<Held[]> {
  const res = await fetch(`/api/live?who=${who}`)
  if (!res.ok) throw new ApiError('Your bets could not be read.', res.status)
  return ((await res.json()) as { bets: Sent<Held>[] }).bets.map(readHeld)
}

export type HeldState =
  /** Can be sold now. */
  | 'open'
  /** Running, but nothing can be sold at this moment. `why` says the reason. */
  | 'stuck'
  /** The match is over and the result is being checked. */
  | 'waiting'
  /** The result is called and is paid by itself once the hold is over. */
  | 'called'
  | 'won' | 'lost' | 'refunded' | 'sold'

export interface HeldRow {
  held: Held
  match: Match | null
  state: HeldState
  why: BetState | null
  /** What selling pays now, or what the result pays. In a game's last minutes, what it is worth. Null when there is no price to say it with. */
  worth: bigint | null
  /** Unix seconds. Only while the result is called and not paid yet. */
  paidAfter: bigint | null
  /** What came back minus what was put in, once it is all over. */
  profit: bigint | null
  /** The bigger side, for the sell form. */
  yes: boolean
}

/** `match` is null when it is no longer listed, and undefined when it could not be read. */
export function rowOf(held: Held, match: Match | null | undefined, at: number, now: number): HeldRow {
  const { status, calledAt, hold, holding: h } = held
  const row = { held, match: match ?? null, why: null, worth: null, paidAfter: null, profit: null, yes: h.yes >= h.no }
  const over = (state: HeldState, worth: bigint) => ({ ...row, state, worth, profit: h.received - h.spent })
  if (!h.yes && !h.no) return over('sold', 0n)
  if (status === 'Yes' || status === 'No' || status === 'Void') {
    const pays = status === 'Yes' ? h.yes : status === 'No' ? h.no : h.cost_yes + h.cost_no
    if (h.paid) return over(status === 'Void' ? 'refunded' : pays ? 'won' : 'lost', pays)
    return { ...row, state: 'called', worth: pays, paidAfter: calledAt === null ? null : calledAt + hold }
  }
  if (match === undefined) return { ...row, state: 'stuck', why: 'unreadable' }
  // A match leaves the list a day after kick-off, so a bet without one is waiting for its result.
  if (!match) return { ...row, state: 'waiting' }
  const bet = match.bets.find((b) => b.pick === held.pick)
  const now_ = bet ? stateOf(match, bet, at, now) : match.state === 'post' ? (match.finished ? 'waiting' : 'off') : 'unpriced'
  if (now_ === 'waiting' || now_ === 'off') return { ...row, state: 'waiting', why: now_ }
  // `at` is 0 while a bet in play waits for its own price: the listed one can be far off.
  const worth = bet?.price && at ? moneyFor(h.yes, bet.price.yes.sell) + moneyFor(h.no, bet.price.no.sell) : null
  return now_ === 'open' || now_ === 'updating' ? { ...row, state: 'open', worth } : { ...row, state: 'stuck', why: now_, worth: now_ === 'closing' ? worth : null }
}

const running = (h: Held) => (h.status === 'open' || h.status === 'paused') && (h.holding.yes > 0n || h.holding.no > 0n)

/** What was read about the match of a held bet. `match` as in rowOf. */
export interface Found { match: Match | null | undefined; at: number; ahead: number; players: PlayerBets | null; own: OwnPrices; failed: boolean }

/**
 * The matches of the bets still running, with every price: the match list
 * itself only has the price of who wins. `old` is the last answer, which stays
 * when a new one can't be read.
 */
export async function loadFound(held: Held[], now = Date.now(), old?: Map<string, Found>): Promise<Map<string, Found>> {
  const ids = [...new Set(held.filter(running).flatMap((h) => h.match ?? []))]
  return new Map(await Promise.all(ids.map(async (id): Promise<[string, Found]> => {
    const before = old?.get(id), picks = held.filter((h) => h.match === id && running(h)).flatMap((h) => h.pick ?? [])
    try {
      const { data, at, ahead } = await loadMatch(id)
      const clock = now + ahead
      // Player prices cost credits to read, and those bets can't be sold after kick-off.
      const wanted = phaseOf(data, clock) === 'upcoming' && picks.some((pick) => isPlayerBet({ pick }))
      const kept = before?.players && !before.players.pricesDown ? before.players : null
      const players = wanted ? kept ?? await loadPlayers(id).then((a) => a.data, () => null) : null
      // During play the match can carry prices that are minutes old, so each held bet is asked for on its own.
      const own = await Promise.all(picks.filter((p) => ownPriced(data, p, clock) && data.bets.some((b) => b.pick === p && b.status === 'open')).map(async (pick): Promise<[string, OwnPrices[string]] | []> => {
        try {
          const a = await loadPrice(id, pick)
          return [pick, { price: a.data, at: a.at }]
        } catch (e) {
          if (e instanceof ApiError && e.code === 'no_price') return [pick, { price: null, at: clock }]
          return before?.own[pick] ? [pick, before.own[pick]] : []
        }
      }))
      return [id, { match: data, at, ahead, players, own: Object.fromEntries(own.filter((o) => o.length)) as OwnPrices, failed: false }]
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return [id, { match: null, at: 0, ahead: 0, players: null, own: {}, failed: false }]
      return [id, before?.match ? { ...before, failed: true } : { match: undefined, at: 0, ahead: 0, players: null, own: {}, failed: true }]
    }
  })))
}

/** Each held bet with what is known about its match by now. */
export function rowsFrom(held: Held[], found: Map<string, Found>, now: number): HeldRow[] {
  return held.map((h) => {
    if (h.match === null) return rowOf(h, null, 0, now)
    const f = found.get(h.match)
    // Not asked yet, which is not the same as "can't be read".
    if (!f) return running(h) ? { ...rowOf(h, undefined, 0, now), state: 'open', why: null } : rowOf(h, null, 0, now)
    if (!f.match) return rowOf(h, f.match, 0, now)
    const own = h.pick !== null && ownPriced(f.match, h.pick, now)
    return rowOf(h, withPrices(withPlayers(f.match, f.players), f.own), own ? f.own[h.pick!]?.at ?? 0 : f.at, now)
  })
}

export const loadRows = async (held: Held[], now = Date.now()): Promise<HeldRow[]> => rowsFrom(held, await loadFound(held, now), now)

/** One basketball or NFL bet covers both teams, so its No is the other team winning. */
export const titleOf = (question: string, match: Match | null, pick: string | null, yes: boolean): string =>
  match && isTwoWay(match.league) && pick === 'home' && !yes ? `${match.away.short} to beat ${match.home.short}` : `${yes ? '' : 'No: '}${question}`

/** The shares somebody has on one bet of a match, and the number to sell them by. */
export function sharesOn(held: Held[] | null, match: string, pick: string): { yes: bigint; no: bigint; id?: bigint } {
  const h = held?.find((x) => x.match === match && x.pick === pick)
  return !h || h.holding.paid ? { yes: 0n, no: 0n } : { yes: h.holding.yes, no: h.holding.no, id: h.id }
}

/** A bet somebody still has money in, from either contract. */
export interface Owned { title: string; worth: bigint | null; sell: string | null }

export function ownedOf(rows: HeldRow[], positions: PositionRow[], now: number): Owned[] {
  return [
    ...rows.filter((r) => ['open', 'stuck', 'waiting', 'called'].includes(r.state)).map((r) => ({
      title: titleOf(r.held.question, r.match, r.held.pick, r.yes), worth: r.worth,
      sell: r.state === 'open' ? `/match/${r.held.match}?bet=${r.held.pick}&sell=${r.yes ? 'yes' : 'no'}` : null,
    })),
    ...positions.filter((p) => p.yes || p.no).map((p) => {
      const yes = p.yes >= p.no, open = !outcomeOf(p.m) && p.m.status.tag === 'Open' && Number(p.m.close_time) * 1000 > now
      return { title: `${yes ? '' : 'No: '}${displayQuestion(p.m).replace(/\?$/, '')}`, worth: valueOf(p), sell: open ? `/m/${p.m.id}?sell=${yes ? 'yes' : 'no'}` : null }
    }),
  ]
}
