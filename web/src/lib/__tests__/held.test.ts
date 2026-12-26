import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Match } from '../bets'
import { loadFound, loadRows, ownedOf, readHeld, rowOf, rowsFrom, titleOf, type Held } from '../held'
import { OPEN_IN_PLAY } from '../liveRules'
import type { PositionRow } from '../recent'
import { bet, markets, matches, NOW } from './real'

// The code for football during play is kept working for the day it is switched on.
OPEN_IN_PLAY.EPL = true

const U = 10_000_000n
const villa = matches.find((m) => m.home.short === 'Aston Villa' && m.away.short === 'Leeds')!
const lakers = matches.find((m) => m.home.short === 'Lakers' && m.away.short === '76ers')!
const none = { yes: 0n, no: 0n, cost_yes: 0n, cost_no: 0n, spent: 0n, received: 0n, paid: false }
const held = (holding: Partial<Held['holding']>, over: Partial<Held> = {}): Held => ({
  id: 1n, question: 'Aston Villa to beat Leeds', match: villa.id, pick: 'home', status: 'open', calledAt: null, hold: 600n, holding: { ...none, ...holding }, ...over,
})
const ten = { yes: 10n * U, cost_yes: 4n * U, spent: 4n * U }
const row = (h: Held, m: Match | null | undefined = villa, at = NOW, now = NOW) => rowOf(h, m, at, now)

describe('a bet that is still running', () => {
  it('is worth what selling it pays now, after the fee', () => {
    // 10 shares at 39 cents, less 2%.
    expect(row(held(ten))).toMatchObject({ state: 'open', worth: 38_220_000n, yes: true, profit: null })
    // 10 No shares at 60 cents, less 2%.
    expect(row(held({ no: 10n * U }))).toMatchObject({ state: 'open', worth: 58_800_000n, yes: false })
    expect(row(held({ yes: 10n * U, no: 10n * U })).worth).toBe(97_020_000n)
  })
  it('stays open while a price is being asked for again', () => {
    expect(row(held(ten), villa, NOW - 61_000)).toMatchObject({ state: 'open' })
  })
  it('says why it can’t be sold', () => {
    const having = (over: object, m: object = {}) => ({ ...villa, ...m, bets: [bet('home', 'Aston Villa to beat Leeds', over)] })
    expect(row(held(ten), having({ status: 'paused' }))).toMatchObject({ state: 'stuck', why: 'paused', worth: null })
    expect(row(held(ten), having({ price: null }))).toMatchObject({ state: 'stuck', why: 'unpriced', worth: null })
    expect(row(held(ten), having({ price: null }, { pricesDown: true }))).toMatchObject({ state: 'stuck', why: 'unreadable' })
    expect(row(held(ten), { ...villa, bets: [] })).toMatchObject({ state: 'stuck', why: 'unpriced' })
    expect(row(held(ten), having({}, { state: 'in', closing: true }))).toMatchObject({ state: 'stuck', why: 'closing', worth: expect.any(BigInt) })
    expect(rowOf(held(ten), undefined, 0, NOW)).toMatchObject({ state: 'stuck', why: 'unreadable', worth: null })
  })
  it('closes a player bet at kick-off', () => {
    const player = held(ten, { pick: 'player-1-goals-0.5' }), m = { ...villa, bets: [bet('player-1-goals-0.5', 'x')] }
    expect(row(player, m)).toMatchObject({ state: 'open' })
    expect(row(player, m, NOW, villa.kickoff * 1000)).toMatchObject({ state: 'stuck', why: 'closed' })
  })
  it('waits for the result once the match is over, or gone from the list', () => {
    expect(row(held(ten), { ...villa, state: 'post', finished: true })).toMatchObject({ state: 'waiting', why: 'waiting' })
    expect(row(held(ten), { ...villa, state: 'post', finished: false })).toMatchObject({ state: 'waiting', why: 'off' })
    expect(row(held(ten), { ...villa, state: 'post', finished: true, bets: [] })).toMatchObject({ state: 'waiting', why: 'waiting' })
    expect(row(held(ten), null)).toMatchObject({ state: 'waiting' })
  })
})

describe('a bet with a result', () => {
  it('shows what will be paid, and when, before it is paid', () => {
    const called = { status: 'Yes', calledAt: 1000n } as const
    expect(row(held(ten, called))).toMatchObject({ state: 'called', worth: 10n * U, paidAfter: 1600n, profit: null })
    expect(row(held(ten, { ...called, status: 'No' }))).toMatchObject({ state: 'called', worth: 0n })
    expect(row(held(ten, { ...called, status: 'Void' }))).toMatchObject({ state: 'called', worth: 4n * U })
  })
  it('counts the profit once it is paid', () => {
    const over = (status: Held['status'], received: bigint) => row(held({ ...ten, received, paid: true }, { status, calledAt: 1n }))
    expect(over('Yes', 10n * U)).toMatchObject({ state: 'won', profit: 6n * U, paidAfter: null })
    expect(over('No', 0n)).toMatchObject({ state: 'lost', profit: -4n * U, worth: 0n })
    expect(over('Void', 4n * U)).toMatchObject({ state: 'refunded', profit: 0n })
  })
  it('keeps a bet that was sold early, whatever the result was', () => {
    for (const status of ['open', 'Yes', 'No'] as const) expect(row(held({ spent: 4n * U, received: 3n * U }, { status }))).toMatchObject({ state: 'sold', profit: -1n * U })
  })
})

it('names the other team for No on a basketball winner', () => {
  expect(titleOf('Lakers to beat 76ers', lakers, 'home', false)).toBe('76ers to beat Lakers')
  expect(titleOf('Lakers to beat 76ers', lakers, 'home', true)).toBe('Lakers to beat 76ers')
  expect(titleOf('Lakers v 76ers: over 213.5 points', lakers, 'points-213.5', false)).toBe('No: Lakers v 76ers: over 213.5 points')
  expect(titleOf('Aston Villa to beat Leeds', villa, 'home', false)).toBe('No: Aston Villa to beat Leeds')
})

it('lists only bets with money still in them, each with the right sell form', () => {
  const market = markets.find((m) => m.id === 236n)!
  const position = (over: Partial<PositionRow>): PositionRow => ({ m: market, yes: 0n, no: 0n, cost: null, paid: 0n, received: 0n, ...over })
  const owned = ownedOf([row(held(ten)), row(held({ no: U })), row(held(ten), null), row(held({ spent: U })), row(held({ ...ten, paid: true }, { status: 'No' }))],
    [position({ no: 10n * U }), position({}), position({ m: { ...market, close_time: 1n }, yes: U })], NOW)
  expect(owned.map((o) => [o.title, o.sell])).toEqual([
    ['Aston Villa to beat Leeds', `/match/${villa.id}?bet=home&sell=yes`],
    ['No: Aston Villa to beat Leeds', `/match/${villa.id}?bet=home&sell=no`],
    ['Aston Villa to beat Leeds', null],
    ['No: Will Arsenal win the 2026-27 Premier League', '/m/236?sell=no'],
    ['Will Arsenal win the 2026-27 Premier League', null],
  ])
  expect(owned[3].worth).toBe(5n * U)
})

describe('reading the prices of what somebody holds', () => {
  beforeEach(() => { vi.useFakeTimers({ now: NOW, toFake: ['Date'] }) })
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body, (_, v) => (typeof v === 'bigint' ? String(v) : v)), { status, headers: { date: new Date().toUTCString() } })
  const serve = (answer: (url: string) => Response) => { const asked: string[] = []; vi.stubGlobal('fetch', async (url: string) => { asked.push(url); return answer(url) }); return asked }
  const player = bet('player-1-goals-0.5', 'Somebody to score'), goals = bet('goals-2.5', 'over 2.5')

  it('asks once per running match, and for player prices only when they are needed', async () => {
    const asked = serve((url) => (url.includes('players') ? json({ bets: [player], pricesDown: false, at: NOW }) : json({ match: { ...villa, bets: [...villa.bets, goals] }, at: NOW })))
    const rows = await loadRows([held(ten, { pick: 'goals-2.5' }), held(ten), held({ ...ten, paid: true }, { match: 'EPL:9', status: 'Yes' }), held({ spent: U }, { match: 'EPL:8' })], NOW)
    expect(rows.map((r) => r.state)).toEqual(['open', 'open', 'won', 'sold'])
    expect(asked).toEqual([`/api/live?match=${villa.id}`])
    expect((await loadRows([held(ten, { pick: player.pick })], NOW))[0].state).toBe('open')
    expect(asked.slice(1)).toEqual([`/api/live?match=${villa.id}`, `/api/live?players=${villa.id}`])
    vi.setSystemTime(villa.kickoff * 1000)
    await loadRows([held(ten, { pick: player.pick })])
    expect(asked).toHaveLength(4)
  })
  it('tells a match that is gone from one that could not be read', async () => {
    serve(() => json({ error: 'x' }, 404))
    expect((await loadRows([held(ten)], NOW))[0]).toMatchObject({ state: 'waiting' })
    serve(() => json({ error: 'x' }, 503))
    expect((await loadRows([held(ten)], NOW))[0]).toMatchObject({ state: 'stuck', why: 'unreadable' })
  })

  const playing = { ...villa, state: 'in' as const }
  it('prices a bet in play from its own market, not from the match', async () => {
    const own = { yes: { buy: 7000n, sell: 6900n, max: '0' }, no: { buy: 3100n, sell: 3000n, max: '0' }, at: NOW }
    const asked = serve((url) => (url.includes('pick') ? json(own) : json({ match: playing, at: NOW })))
    const [r] = await loadRows([held(ten)])
    expect(asked).toEqual([`/api/live?match=${villa.id}`, `/api/live?match=${villa.id}&pick=home`])
    // 10 shares at 69 cents, less 2%. The match itself still says 39.
    expect(r).toMatchObject({ state: 'open', worth: 67_620_000n })
  })
  it('says no worth in play until that price is there, and none when there is none', async () => {
    serve((url) => (url.includes('pick') ? json({ error: 'x', code: 'slow' }, 503) : json({ match: playing, at: NOW })))
    expect((await loadRows([held(ten)]))[0]).toMatchObject({ state: 'open', worth: null })
    serve((url) => (url.includes('pick') ? json({ error: 'x', code: 'no_price' }, 503) : json({ match: playing, at: NOW })))
    expect((await loadRows([held(ten)]))[0]).toMatchObject({ state: 'stuck', why: 'unpriced', worth: null })
  })
  it('keeps the last answer when a new one fails, and asks for player prices once', async () => {
    const asked = serve((url) => (url.includes('players') ? json({ bets: [player], pricesDown: false, at: NOW }) : json({ match: villa, at: NOW })))
    const mine = [held(ten, { pick: player.pick })], first = await loadFound(mine), again = await loadFound(mine, NOW, first)
    expect(asked.filter((u) => u.includes('players'))).toHaveLength(1)
    serve(() => json({ error: 'x' }, 503))
    const later = await loadFound(mine, NOW, again)
    expect(later.get(villa.id)).toMatchObject({ failed: true, at: NOW })
    expect(rowsFrom(mine, later, NOW)[0]).toMatchObject({ state: 'open', worth: 38_220_000n })
  })
  it('does not say "can’t be read" before it has asked', () => {
    expect(rowsFrom([held(ten)], new Map(), NOW)[0]).toMatchObject({ state: 'open', why: null, worth: null })
    expect(rowsFrom([held({ ...ten, paid: true }, { status: 'No' })], new Map(), NOW)[0]).toMatchObject({ state: 'lost' })
  })
})

it('reads an answer of the server', () => {
  const sent = { id: '7', question: 'q', match: null, pick: null, status: 'open' as const, calledAt: '5', hold: '600', holding: { yes: '1', no: '0', cost_yes: '2', cost_no: '0', spent: '2', received: '0', paid: false } }
  expect(readHeld(sent)).toEqual({ ...sent, id: 7n, calledAt: 5n, hold: 600n, holding: { yes: 1n, no: 0n, cost_yes: 2n, cost_no: 0n, spent: 2n, received: 0n, paid: false } })
})
