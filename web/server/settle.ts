// Gives finished bets their result and pays everyone. Safe to run at any time,
// as often as you like, and by two servers at once: every step looks at what
// Stellar says now, and doing a step twice changes nothing.
import type { LiveBet } from '../src/contracts/live.js'
import { contractError, liveReader, readHoldings, type Held } from './chain.js'
import { betKey, refFor, refOf, type BetRef } from './live.js'
import { call, pause, pay, REFUND_AFTER, refundLate } from './liveOps.js'
import { readBets } from './list.js'
import { espn, readMatch, type Event, type League, type Match } from './match.js'
import { playerAnswers, readPlayerLines } from './playerResults.js'
import { coinstats } from './price.js'
import { inGroups, remember } from './remember.js'
import { fromMarket, fromNumbers, needsMore, readFinal, readHalf, type Final, type Result, type SettledMarket, type Summary } from './results.js'

/** Bets or people one transaction handles; proven by the contract's own tests. */
export const GROUP = 25
/** Nothing new is started after this long. The next run carries on. */
const TIME_LIMIT = 50_000
/** Stellar's clock is its last block, so it can be a little behind ours. */
const CLOCK_GAP = 10
const MARKET_FOR = 120_000

/** Settling a bet on a player who never played waits this long after the start. */
const NOT_PLAYED_AFTER = 6 * 3600

/** "Void" is only for a bet on a player who didn't play: everyone is refunded. */
type Called = Result | 'Void'
/** What both sources say about one bet. Null is "no answer". */
export interface Verdict { finished: boolean; numbers: Called | null; market: Called | null }
export type Step = { do: 'call'; outcome: Called } | { do: 'take back' | 'refund' | 'pay' | 'wait' | 'nothing' }

export const isFinal = (b: LiveBet, now: number) => b.status.tag === 'Called' && now >= Number(b.status.values[1] + b.hold) + CLOCK_GAP

/** True for bets whose result still has to be looked up. */
export function needsVerdict(b: LiveBet, now: number): boolean {
  if (!(b.yes || b.no) || now < Number(b.refund_after) - REFUND_AFTER) return false
  // "Void" is never changed here: it may be the operator's own decision.
  return b.status.tag !== 'Called' || (b.status.values[0].tag !== 'Void' && !isFinal(b, now))
}

/** The next step for one bet. `v` is null when a source could not be read. */
export function nextStep(b: LiveBet, v: Verdict | null, now: number): Step {
  if (!(b.yes || b.no)) return { do: 'nothing' }
  if (isFinal(b, now)) return { do: 'pay' }
  const agreed = v?.finished && v.numbers === v.market ? v.numbers : null
  if (b.status.tag === 'Called') {
    const was = b.status.values[0].tag
    if (was === 'Void' || !v || agreed === was) return { do: 'wait' }
    if (agreed) return { do: 'call', outcome: agreed }
    const doubt = !v.finished || (v.numbers ?? was) !== was || (v.market ?? was) !== was
    return { do: doubt ? 'take back' : 'wait' }
  }
  if (agreed) return { do: 'call', outcome: agreed }
  return { do: now >= Number(b.refund_after) + CLOCK_GAP ? 'refund' : 'wait' }
}

// ---------- the outside world, swapped out in tests ----------

/** A match and its final numbers, which are null until it has been played. */
async function finalOf(league: League, eventId: string, more: boolean): Promise<{ match: Match; final: Final | null }> {
  return remember(`final:${league}:${eventId}:${more}`, 20_000, async () => {
    const event = (await espn(league, `scoreboard/${eventId}`)) as Event
    const match = readMatch(league, event)
    if (!match) throw new Error('espn: unexpected answer')
    const final = readFinal(match, event)
    if (final && more) {
      const summary = (await espn(league, `summary?event=${eventId}`)) as Summary
      final.half = readHalf(match, final.score, summary)
      final.players = readPlayerLines(match, final.score, summary)
    }
    return { match, final }
  })
}

export const world = {
  now: () => Date.now() / 1000,
  bets: readBets,
  final: finalOf,
  market: async (slug: string): Promise<SettledMarket> =>
    (await remember(`settled:${slug}`, MARKET_FOR, () => coinstats<{ data?: SettledMarket }>(`markets/${encodeURIComponent(slug)}`, true))).data ?? {},
  holders: async (id: bigint, start: number): Promise<string[]> => (await liveReader().holders({ id, start, limit: 50 })).result,
  holdings: readHoldings,
  call, pause, pay, refundLate,
}
type World = typeof world

// ---------- the run ----------

async function verdict(ref: BetRef, more: boolean, w: World): Promise<Verdict> {
  const { match, final } = await w.final(ref.league, ref.eventId, more)
  if (!final) return { finished: false, numbers: null, market: null }
  if (ref.bet.kind === 'player') {
    const { table, events } = playerAnswers(ref.bet, final.players)
    // This can't be taken back, so the line-up gets time to be corrected.
    const early = table === 'Void' && w.now() < match.kickoff + NOT_PLAYED_AFTER
    return { finished: true, numbers: early ? null : table, market: early ? null : events }
  }
  // A match moved to another day has other markets, so an old bet has no answer.
  const now = refFor(match, ref.bet)
  if (!now || betKey(now) !== betKey(ref)) return { finished: true, numbers: null, market: null }
  return { finished: true, numbers: fromNumbers(ref.bet, final), market: fromMarket(ref.bet, match, await w.market(ref.slug)) }
}

export interface Settled {
  called: { id: bigint; outcome: Called }[]
  takenBack: bigint[]
  refunded: bigint[]
  /** People paid, counted once per bet. */
  paid: number
  /** Bets that are over but have no result both sources agree on yet. */
  waiting: bigint[]
  /** Something failed or time ran out: run again. */
  again: boolean
  hashes: string[]
}

const pieces = <T>(list: T[]) => Array.from({ length: Math.ceil(list.length / GROUP) }, (_, i) => list.slice(i * GROUP, (i + 1) * GROUP))

export async function run(w: World = world): Promise<Settled> {
  const start = w.now()
  const done: Settled = { called: [], takenBack: [], refunded: [], paid: 0, waiting: [], again: false, hashes: [] }
  const late = () => (w.now() - start) * 1000 > TIME_LIMIT
  /** One failed step never stops the others. */
  const attempt = async (what: string, step: () => Promise<{ hash: string }>): Promise<boolean> => {
    if (late()) return !(done.again = true)
    try {
      const { hash } = await step()
      if (hash) done.hashes.push(hash)
      return true
    } catch (e) {
      console.error('settling failed:', what, e)
      done.again = true
      return false
    }
  }

  const bets = await w.bets()
  const open = bets.filter((b) => needsVerdict(b, start))
  // Bets on one match share one look at ESPN, so ask for the details only once.
  const more = new Set(open.flatMap((b) => { const r = refOf(b.key); return r && needsMore(r.bet) ? [r.eventId] : [] }))
  const verdicts = new Map<bigint, Verdict | null>()
  await inGroups(open, 8, async (b) => {
    const ref = refOf(b.key)
    try {
      verdicts.set(b.id, ref && (await verdict(ref, more.has(ref.eventId), w)))
    } catch (e) {
      console.error('no result for bet', String(b.id), b.key, e)
      verdicts.set(b.id, null)
      done.again = true
    }
  })

  const steps = bets.map((b) => ({ b, step: nextStep(b, verdicts.get(b.id) ?? null, start) }))
  const having = (what: Step['do']) => steps.filter((s) => s.step.do === what).map((s) => s.b)
  for (const { b, step } of steps) {
    const v = verdicts.get(b.id)
    if (v?.numbers && v.market && v.numbers !== v.market) console.error('sources disagree', String(b.id), b.key, v)
    if (step.do === 'wait' && b.status.tag !== 'Called' && v?.finished) done.waiting.push(b.id)
  }

  // Doubtful results first: those are the ones where time matters.
  for (const ids of pieces(having('take back').map((b) => b.id)))
    if (await attempt('take back', () => w.pause(ids))) done.takenBack.push(...ids)
  const calls = steps.flatMap(({ b, step }) => (step.do === 'call' ? [{ id: b.id, outcome: step.outcome }] : []))
  for (const group of pieces(calls))
    if (await attempt('call', () => w.call(group))) done.called.push(...group)
  for (const { id } of having('refund'))
    if (await attempt('refund', () => w.refundLate(id))) done.refunded.push(id)

  const due = (await Promise.all(having('pay').map((b) => unpaid(b, w)))).flat()
  for (const group of pieces(due)) await payGroup(group)
  return done

  /** If one person can't be paid, everyone else in the group still is. */
  async function payGroup(group: Held[]): Promise<void> {
    if (late()) { done.again = true; return }
    try {
      const { hash } = await w.pay(group)
      if (hash) done.hashes.push(hash)
      done.paid += group.length
    } catch (e) {
      const refused = contractError(e) !== null || String((e as Error)?.message ?? e).includes('HostError')
      if (refused && group.length > 1) {
        const middle = Math.ceil(group.length / 2)
        await payGroup(group.slice(0, middle))
        return payGroup(group.slice(middle))
      }
      console.error('not paid', group.map((h) => `${h.id}:${h.who}`).join(' '), e)
      done.again = true
    }
  }
}

/** Everyone still to be paid: they hold shares and have not had their money. */
export async function unpaid(b: LiveBet, w: Pick<World, 'holders' | 'holdings'> = world): Promise<Held[]> {
  const people = new Set<string>()
  for (let start = 0; start < b.holders; start += 50) for (const who of await w.holders(b.id, start)) people.add(who)
  const list = [...people].map((who) => ({ id: b.id, who }))
  const held = await w.holdings(list)
  return list.filter((_, i) => { const h = held[i]; return h && !h.paid && (h.yes || h.no) })
}

/** One run at a time in this server; anyone who asks meanwhile shares it. */
let running: Promise<Settled> | null = null
export const settle = () => (running ??= run().finally(() => { running = null }))
