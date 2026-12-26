import { describe, expect, it } from 'vitest'
import type { LiveBet } from '../../src/contracts/live'
import { handle, HttpError } from '../http'
import { betKey, decide, nonceFor, parseBetKey, plainError, type TradeRequest } from '../live'
import { readMatch } from '../match'
import { readPrice } from '../price'

const NOW = Date.parse('2026-12-25T11:42:30Z')
// The real answer for Knicks v Spurs on Dec 25, 2026: "yes" is the Spurs.
const body = (over = {}) => ({
  data: {
    outcomes: ['Spurs', 'Knicks'],
    prices: { yes: { bestBid: 0.65, bestAsk: 0.66 }, no: { bestBid: 0.34, bestAsk: 0.35 } },
    lastUpdated: '2026-12-25T11:42:04.990Z',
    ...over,
  },
})
const KNICKS = 'New York Knicks', SPURS = 'San Antonio Spurs'

describe('reading a price', () => {
  it('picks the side by team name, not by position', () => {
    expect(readPrice(body(), KNICKS, NOW)).toMatchObject({ yes: { buy: 3500n, sell: 3400n }, no: { buy: 6600n, sell: 6500n } })
    expect(readPrice(body(), SPURS, NOW)).toMatchObject({ yes: { buy: 6600n, sell: 6500n }, no: { buy: 3500n, sell: 3400n } })
  })
  it('rounds in the reserve’s favour', () => {
    const p = { yes: { bestBid: 0.65001, bestAsk: 0.65999 }, no: { bestBid: 0.34001, bestAsk: 0.34999 } }
    expect(readPrice(body({ prices: p }), SPURS, NOW)?.yes).toEqual({ buy: 6600n, sell: 6500n })
  })
  it.each([
    ['an old price', {}, KNICKS, NOW + 60_000],
    ['no time on it', { lastUpdated: undefined }, KNICKS, NOW],
    ['the wrong match', { outcomes: ['Heat', 'Celtics'] }, KNICKS, NOW],
    ['both names matching', { outcomes: ['Knicks', 'New York Knicks'] }, KNICKS, NOW],
    ['a wide spread', { prices: { yes: { bestBid: 0.5, bestAsk: 0.66 }, no: { bestBid: 0.34, bestAsk: 0.5 } } }, KNICKS, NOW],
    ['an empty side', { prices: { yes: { bestBid: 0.65, bestAsk: 0.66 }, no: {} } }, KNICKS, NOW],
    ['a nearly decided match', { prices: { yes: { bestBid: 0.985, bestAsk: 0.99 }, no: { bestBid: 0.01, bestAsk: 0.015 } } }, KNICKS, NOW],
    ['free money across both sides', { prices: { yes: { bestBid: 0.6, bestAsk: 0.61 }, no: { bestBid: 0.34, bestAsk: 0.35 } } }, KNICKS, NOW],
  ])('refuses %s', (_name, over, team, now) => {
    expect(readPrice(body(over), team, now)).toBeNull()
  })
  it('refuses an empty answer', () => expect(readPrice({}, KNICKS, NOW)).toBeNull())
})

const event = (state: string, completed = false, scores = ['0', '0']) => ({
  id: '401909097',
  date: '2026-12-25T17:00Z',
  status: { type: { state, completed } },
  competitions: [{ competitors: [
    { homeAway: 'home', score: scores[0], team: { displayName: KNICKS } },
    { homeAway: 'away', score: scores[1], team: { displayName: SPURS } },
  ] }],
})

describe('reading a match', () => {
  it('knows teams, score and stage', () => {
    expect(readMatch('NBA', event('in', false, ['51', '48']))).toMatchObject({ home: { name: KNICKS, score: 51 }, away: { name: SPURS, score: 48 }, state: 'in', finished: false })
    expect(readMatch('NBA', event('post', true))?.finished).toBe(true)
  })
  it('gives the club colour only when it really is one', () => {
    const color = (c?: string) => readMatch('NBA', { ...event('pre'), competitions: [{ competitors: event('pre').competitions[0].competitors.map((x) => ({ ...x, team: { ...x.team, color: c } })) }] })?.home.color
    expect(color('1d428a')).toBe('#1d428a')
    for (const bad of [undefined, '', '1d4', 'red;}', '1d428a00']) expect(color(bad)).toBe('')
  })
  it('does not call a postponed match finished', () => expect(readMatch('NBA', event('post', false))?.finished).toBe(false))
  it('refuses answers it does not understand', () => {
    expect(readMatch('NBA', {})).toBeNull()
    expect(readMatch('NBA', event('unknown'))).toBeNull()
  })
})

describe('deciding a trade', () => {
  const bet = (status: LiveBet['status']) => ({ id: 1n, status, round: 0 }) as LiveBet
  const open = bet({ tag: 'Open', values: undefined })
  const match = readMatch('NBA', event('pre'))!
  const price = readPrice(body(), KNICKS, NOW)!
  const t = (over: Partial<TradeRequest> = {}): TradeRequest => ({ bet: 1n, buy: true, yes: true, qty: 1n, seen: 3500n, request: 'r', before: Infinity, ...over })
  const now = NOW / 1000
  const refusal = (f: () => unknown) => { try { f() } catch (e) { return (e as HttpError).code } return 'allowed' }

  it('uses the buying price to buy and the lower selling price to sell', () => {
    expect(decide(t(), open, match, price, now)).toBe(3500n)
    expect(decide(t({ buy: false, seen: 3400n }), open, match, price, now)).toBe(3400n)
    expect(decide(t({ yes: false, seen: 6600n }), open, match, price, now)).toBe(6600n)
  })
  it('says what the price is now when it refuses the old one', async () => {
    const answer = await handle(async () => { decide(t({ seen: 3000n }), open, match, price, now); return new Response() })(new Request('http://x'))
    expect(answer.status).toBe(409)
    expect(await answer.json()).toEqual({ error: 'The price moved to 35¢. Check it and try again.', code: 'price_moved', price: '3500' })
  })
  it('allows 1¢ of movement, no more, and always gives a better price', () => {
    expect(decide(t({ seen: 3400n }), open, match, price, now)).toBe(3500n)
    expect(refusal(() => decide(t({ seen: 3399n }), open, match, price, now))).toBe('price_moved')
    expect(refusal(() => decide(t({ buy: false, seen: 3501n }), open, match, price, now))).toBe('price_moved')
    expect(decide(t({ seen: 5000n }), open, match, price, now)).toBe(3500n)
  })
  it('allows 3¢ during play by either clock, no more', () => {
    for (const [m, at] of [[match, match.kickoff], [readMatch('NBA', event('in'))!, now]] as const) {
      const no = { yes: false }
      expect(decide(t({ ...no, seen: 6300n }), open, m, price, at)).toBe(6600n)
      expect(refusal(() => decide(t({ ...no, seen: 6299n }), open, m, price, at))).toBe('price_moved')
      expect(decide(t({ ...no, buy: false, seen: 6800n }), open, m, price, at)).toBe(6500n)
      expect(refusal(() => decide(t({ ...no, buy: false, seen: 6801n }), open, m, price, at))).toBe('price_moved')
    }
  })
  it('allows less on a cheap bet, where 3¢ is a big part of the prize', () => {
    const live = readMatch('NBA', event('in'))!
    expect(decide(t({ seen: 3325n }), open, live, price, now)).toBe(3500n)
    expect(refusal(() => decide(t({ seen: 3324n }), open, live, price, now))).toBe('price_moved')
    expect(decide(t({ buy: false, seen: 3578n }), open, live, price, now)).toBe(3400n)
    expect(refusal(() => decide(t({ buy: false, seen: 3579n }), open, live, price, now))).toBe('price_moved')
  })
  it('stops when the match is over, finished or called off', () => {
    expect(refusal(() => decide(t(), open, readMatch('NBA', event('post', true))!, price, now))).toBe('started')
    expect(refusal(() => decide(t(), open, readMatch('NBA', event('post', false))!, price, now))).toBe('started')
  })
  it('stops when the bet is paused or decided', () => {
    expect(refusal(() => decide(t(), bet({ tag: 'Paused', values: undefined }), match, price, now))).toBe('paused')
    expect(refusal(() => decide(t(), bet({ tag: 'Called', values: [{ tag: 'Yes', values: undefined }, 1n] }), match, price, now))).toBe('closed')
  })
})

it('writes and reads a bet key', () => {
  const ref = { league: 'NBA', eventId: '401909097', bet: { kind: 'win', side: 'home' }, slug: 'nba-sas-nyk-2026-12-25' } as const
  // The key of the first bet on testnet must keep working.
  expect(betKey(ref)).toBe('NBA:401909097:home:nba-sas-nyk-2026-12-25')
  expect(parseBetKey(betKey(ref))).toEqual(ref)
  for (const bad of ['', 'NBA:1:home', 'XYZ:1:home:a', 'NBA:1:home:../x', 'NBA:1:draw:a', 'NBA:1:goals-2.5:a', 'toString:1:home:a']) expect(() => parseBetKey(bad)).toThrow('No such bet')
})

it('counts one press once, and keeps people apart', () => {
  // The page looks for this same number on Stellar when an answer gets lost.
  expect(nonceFor('GCJIPCKZFNMDRNTIFDSIG47HMJGZIVR4NEWIBVOVWKVKGBHEC3I4BZ4T', 'a-request')).toBe(11895252878493504071n)
  expect(nonceFor('A', 'press-1')).toBe(nonceFor('A', 'press-1'))
  expect(nonceFor('A', 'press-1')).not.toBe(nonceFor('A', 'press-2'))
  expect(nonceFor('A', 'press-1')).not.toBe(nonceFor('B', 'press-1'))
})

it('turns contract refusals into plain words and leaves the rest alone', () => {
  expect((plainError(new Error('HostError: Error(Contract, #106)')) as HttpError).code).toBe('already_placed')
  const other = new Error('network down')
  expect(plainError(other)).toBe(other)
})
