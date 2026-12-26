import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchPrice, fetchPriceAfter, readBook } from '../price'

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
it('asks once more for a page when a newer price is on its way', async () => {
  // CoinStats keeps an answer 30 s; asking for an older one makes it take a new one.
  answers = [aged(45), aged(1)]
  const got = fetchPrice(`m-${++market}`, 'New York Knicks', 30_000).then((p) => Date.now() - p.at)
  await vi.runAllTimersAsync()
  expect(await got).toBeLessThan(5_000)
  expect(asked).toBe(2)
})
it('still gives a page the older price when no newer one comes, up to a minute old', async () => {
  answers = [aged(40)]
  const got = fetchPrice(`m-${++market}`, 'New York Knicks', 30_000).then((p) => p.yes.buy)
  await vi.runAllTimersAsync()
  expect(await got).toBe(3500n)
  expect(asked).toBe(4)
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

describe('a price for a bet during play', () => {
  const KNICKS = 'New York Knicks'
  let bookKept: number, pricesKept: number, calls: string[]
  /** CoinStats as measured: each answer is kept 30 s, and the first ask after that still gets the old one. */
  const source = (over: { book?: object; down?: string } = {}) => vi.stubGlobal('fetch', async (url: string) => {
    const which = url.endsWith('/orderbook') ? 'book' : 'prices'
    calls.push(which)
    if (over.down === which || over.down === 'both') return new Response('', { status: 500 })
    const taken = which === 'book' ? bookKept : pricesKept
    if (Date.now() - taken >= 30_000) { if (which === 'book') bookKept = Date.now(); else pricesKept = Date.now() }
    return which === 'prices' ? aged((Date.now() - taken) / 1000)() : Response.json({ data: { ...book(), fetchedAt: new Date(taken).toISOString(), ...over.book } })
  })
  const level = (price: number, money = 5_000) => ({ price, size: money / price })
  const book = () => ({
    outcomes: ['Spurs', 'Knicks'],
    books: {
      yes: { bids: [level(0.6), level(0.63)], asks: [level(0.66), level(0.64)] },
      no: { bids: [level(0.36), level(0.34)], asks: [level(0.4), level(0.37)] },
    },
  })
  const askAfter = async () => {
    const after = Date.now()
    const settled = fetchPriceAfter('live', KNICKS, after).then((p) => ({ buy: p.yes.buy, new: p.at >= after }), (e) => e.code)
    await vi.runAllTimersAsync()
    return { got: await settled, took: Date.now() - after }
  }
  beforeEach(() => { calls = []; bookKept = pricesKept = START - 600_000 })

  it('skips the old answer after a quiet spell and takes the next', async () => {
    source()
    expect(await askAfter()).toEqual({ got: { buy: 3700n, new: true }, took: 600 })
  })
  it('uses the other answer when the book was just renewed for somebody else', async () => {
    source(); bookKept = START - 5_000
    const { got, took } = await askAfter()
    expect(got).toEqual({ buy: 3500n, new: true })
    expect(took).toBeLessThan(1_000)
  })
  it('waits when both were just renewed, and never uses a price from before the press', async () => {
    source(); bookKept = START - 2_000; pricesKept = START - 1_000
    const { got, took } = await askAfter()
    expect(got).toMatchObject({ new: true })
    expect(took).toBeGreaterThan(27_000)
    expect(took).toBeLessThan(33_000)
  })
  it('gives up when nothing new comes', async () => {
    source({ book: { fetchedAt: new Date(START - 60_000).toISOString() } })
    const { got, took } = await askAfter()
    expect(got).toBe('no_price')
    expect(took).toBeLessThan(35_000)
  })
  it.each([['no time on it', { fetchedAt: undefined }], ['another match', { outcomes: ['Heat', 'Celtics'], fetchedAt: new Date(START + 1).toISOString() }]])('refuses a book with %s', async (_n, over) => {
    source({ book: over })
    expect((await askAfter()).got).toBe('no_price')
  })
  it('refuses when the source is down', async () => {
    source({ down: 'both' })
    expect((await askAfter()).got).toBe('no_price')
  })
  it('sorts the book itself and needs enough money at the price', () => {
    const at = { fetchedAt: new Date(START).toISOString() }
    expect(readBook({ data: { ...book(), ...at } }, KNICKS)).toMatchObject({ yes: { buy: 3700n, sell: 3600n }, no: { buy: 6400n, sell: 6300n }, at: START })
    const thin = book()
    thin.books.no.asks = [level(0.37, 40), level(0.38, 70)]
    expect(readBook({ data: { ...thin, ...at } }, KNICKS)?.yes.buy).toBe(3800n)
    thin.books.no.asks = [level(0.37, 40)]
    expect(readBook({ data: { ...thin, ...at } }, KNICKS)).toBeNull()
  })
  it('refuses a wide gap, as after a goal', () => {
    const wide = book()
    wide.books.no.asks = [level(0.45)]
    expect(readBook({ data: { ...wide, fetchedAt: new Date(START).toISOString() } }, KNICKS)).toBeNull()
  })
})
