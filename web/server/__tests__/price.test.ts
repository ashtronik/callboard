import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fetchPrice } from '../price'

const START = Date.parse('2026-12-25T12:00:00Z')
let asked: number
let answers: (() => Response)[]

/** An answer whose price is this many seconds old when it is given. */
const aged = (seconds: number, over = {}) => () => Response.json({
  data: {
    outcomes: ['Spurs', 'Knicks'],
    prices: { yes: { bestBid: 0.65, bestAsk: 0.66 }, no: { bestBid: 0.34, bestAsk: 0.35 } },
    lastUpdated: new Date(Date.now() - seconds * 1000).toISOString(),
    ...over,
  },
})

beforeEach(() => {
  vi.useFakeTimers({ now: START })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  asked = 0
  vi.stubGlobal('fetch', async () => answers[Math.min(asked++, answers.length - 1)]())
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

let market = 0
/** Each test uses its own market, so nothing is remembered between them. */
async function ask(slug = `m-${++market}`) {
  const settled = fetchPrice(slug, 'New York Knicks').then((p) => p.yes.buy, (e) => e.code)
  await vi.runAllTimersAsync()
  return settled
}

it('asks again when the first answer is old', async () => {
  answers = [aged(300), aged(2)]
  expect(await ask()).toBe(3500n)
  expect(asked).toBe(2)
})
it('gives up when it stays old', async () => {
  answers = [aged(300)]
  expect(await ask()).toBe('no_price')
  expect(asked).toBe(4)
})
it('shares one answer between people, then asks again', async () => {
  answers = [aged(2)]
  await Promise.all([ask('shared'), ask('shared')])
  expect(asked).toBe(1)
  vi.setSystemTime(START + 60_000)
  await ask('shared')
  expect(asked).toBe(2)
})
it('does not keep asking when the price is fresh but unusable', async () => {
  answers = [aged(2, { outcomes: ['Heat', 'Celtics'] })]
  expect(await ask()).toBe('no_price')
  expect(asked).toBe(1)
})
it.each([401, 429, 500])('refuses on error %i and remembers nothing', async (status) => {
  // Being refused for asking too often is tried three times; an error once.
  answers = [...Array(status === 429 ? 3 : 1).fill(() => new Response('', { status })), aged(2)]
  const slug = `down-${status}`
  expect(await ask(slug)).toBe('no_price')
  expect(await ask(slug)).toBe(3500n)
})
it('refuses when the source does not answer', async () => {
  answers = [() => { throw new Error('timed out') }]
  expect(await ask()).toBe('no_price')
})

it('gets the price when it is only refused once', async () => {
  answers = [() => new Response('', { status: 429 }), aged(2)]
  expect(await ask('busy')).toBe(3500n)
})
