// What the server accepts as a bet, before anything is priced or signed.
import { Buffer } from 'node:buffer'
import { Keypair } from '@stellar/stellar-sdk'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ quoteFor: vi.fn(), trade: vi.fn(), openBet: vi.fn(), getSession: vi.fn(), appWalletFor: vi.fn() }))
vi.mock('../live', () => ({ quoteFor: m.quoteFor, trade: m.trade }))
vi.mock('../liveOps', () => ({ openBet: m.openBet }))
vi.mock('../session', () => ({ getSession: m.getSession }))
vi.mock('../keys', () => ({ appWalletFor: m.appWalletFor }))
vi.mock('../list', () => ({ readMatchId: (id: string) => id.split(':') }))
vi.mock('../settle', () => ({ settle: vi.fn() }))
vi.mock('../history', () => ({ latest: vi.fn() }))
vi.mock('../record', () => ({ readRecords: vi.fn() }))
const { POST } = await import('../../api/live')

const NOW = Date.parse('2026-12-26T13:00:00Z')
const app = Keypair.random(), OUTSIDE = Keypair.random().publicKey()
const buy = { action: 'buy', match: 'EPL:1', pick: 'home', yes: true, qty: '100000000', seen: '5000', request: 'request-1', before: NOW + 40_000 }
const sell = { ...buy, action: 'sell', match: undefined, pick: undefined, bet: '9' }
const post = async (body: object, origin = 'https://callboard.test') => {
  const res = await POST(new Request('https://callboard.test/api/live', { method: 'POST', headers: { origin, host: 'callboard.test', 'content-type': 'application/json' }, body: JSON.stringify(body) }))
  return { status: res.status, body: await res.json() }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ now: NOW })
  m.getSession.mockResolvedValue({ uid: 'ab', app: app.publicKey() })
  m.appWalletFor.mockReturnValue(app)
  m.openBet.mockResolvedValue({ id: 7n })
  m.trade.mockResolvedValue({ price: 5_000n, received: 1n, hash: 'h' })
  m.quoteFor.mockResolvedValue({ quote: { id: 7n }, sig: Buffer.from('abcd', 'hex') })
})
afterEach(() => { vi.useRealTimers() })

it('places a bet by its match and pick from the account\'s own wallet', async () => {
  expect(await post(buy)).toEqual({ status: 200, body: { ok: true, price: '5000', received: '1', hash: 'h' } })
  expect(m.openBet).toHaveBeenCalledWith('EPL', '1', 'home', { who: app.publicKey(), amount: 100_000_000n })
  expect(m.trade).toHaveBeenCalledWith(app, { buy: true, yes: true, qty: 100_000_000n, seen: 5_000n, request: 'request-1', before: NOW + 40_000, bet: 7n })
})

it('sells by number only, and never opens a bet for it', async () => {
  expect((await post(sell)).status).toBe(200)
  expect(m.trade.mock.calls[0][1]).toMatchObject({ buy: false, bet: 9n })
  expect((await post({ ...buy, action: 'sell' })).status).toBe(400)
  expect(m.openBet).not.toHaveBeenCalled()
})

it('refuses more than 100 tUSD at once before it opens a bet, but not a big sale', async () => {
  expect(await post({ ...buy, qty: '1000000001' })).toMatchObject({ status: 400, body: { code: 'too_big' } })
  expect(m.openBet).not.toHaveBeenCalled()
  expect((await post({ ...buy, qty: '1000000000' })).status).toBe(200)
  expect((await post({ ...sell, qty: '1000000001' })).status).toBe(200)
})

it('never signs later than 50 seconds from now, whatever the page asks', async () => {
  await post({ ...buy, before: NOW + 3_600_000 })
  expect(m.trade.mock.calls[0][1].before).toBe(NOW + 50_000)
  // A press that took a minute to arrive keeps its own, passed deadline.
  await post({ ...buy, before: NOW - 10_000 })
  expect(m.trade.mock.calls[1][1].before).toBe(NOW - 10_000)
})

it.each([
  { action: 'give' }, { yes: 'true' }, { yes: undefined }, { qty: 5 }, { qty: '0' }, { qty: '-1' }, { qty: '1.5' }, { qty: '1000000000000001' },
  { seen: '0' }, { seen: '9901' }, { request: 'short' }, { request: undefined }, { before: undefined }, { before: '1' }, { before: 1.5 }, { before: null },
  { bet: 9 }, { bet: '0' }, { match: undefined }, { pick: undefined },
])('refuses %o', async (over) => {
  expect((await post({ ...buy, ...over })).status).toBe(400)
  expect(m.trade).not.toHaveBeenCalled()
})

it('places nothing for somebody who is not signed in, or from another website', async () => {
  expect((await post(buy, 'https://evil.test')).status).toBe(403)
  m.appWalletFor.mockReturnValue(Keypair.random())
  expect((await post(buy)).status).toBe(401)
  m.getSession.mockResolvedValue(null)
  expect(await post(buy)).toMatchObject({ status: 401, body: { code: 'signed_out' } })
  expect(m.trade).not.toHaveBeenCalled()
  expect(m.openBet).not.toHaveBeenCalled()
})

it('gives an outside wallet a signed price, and touches no account', async () => {
  expect(await post({ ...buy, who: OUTSIDE })).toEqual({ status: 200, body: { ok: true, quote: { id: '7' }, sig: 'abcd' } })
  expect(m.quoteFor).toHaveBeenCalledWith(OUTSIDE, expect.objectContaining({ bet: 7n, before: NOW + 40_000 }))
  expect((await post({ ...buy, who: 'GABC' })).status).toBe(400)
  expect(m.trade).not.toHaveBeenCalled()
  expect(m.getSession).not.toHaveBeenCalled()
})
