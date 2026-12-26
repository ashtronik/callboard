import { nativeToScVal } from '@stellar/stellar-sdk'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { chain } from '../env'
import { forget } from '../remember'

const LAST = 145_000, OLDEST = 100_000
/** One ledger every five seconds. */
const clock = (ledger: number) => Date.UTC(2026, 11, 25) + (ledger - LAST) * 5_000
interface Fake { ledger: number; of: 'bet' | 'market'; topic: unknown[]; value: unknown; hash: string }
/** Behaves like Stellar's server: looks through at most 10,000 ledgers, then hands out a cursor. */
const rpc = vi.hoisted(() => ({ events: [] as unknown[], latest: 0, page: 1_000, calls: [] as unknown[], fail: false }))
vi.mock('../send', () => ({
  server: {
    getHealth: async () => ({ oldestLedger: OLDEST, latestLedger: rpc.latest }),
    getEvents: async (r: { startLedger?: number; endLedger?: number; cursor?: string; limit: number }) => {
      if (rpc.fail) throw new Error('fetch failed')
      rpc.calls.push(r)
      const [at, skip] = r.cursor ? r.cursor.split('-').map(Number) : [r.startLedger! * 2 ** 32, 0]
      const from = Math.floor(at / 2 ** 32)
      if (from < OLDEST || from > rpc.latest) throw new Error('startLedger must be within the ledger range')
      const end = Math.min(from + 10_000, r.endLedger ?? Infinity, rpc.latest + 1)
      const all = (rpc.events as Fake[]).filter((e) => e.ledger >= from && e.ledger < end).slice(skip)
      const some = all.slice(0, rpc.page), last = some.at(-1)?.ledger ?? end
      return {
        events: some.map((e) => ({
          contractId: { contractId: () => (e.of === 'bet' ? chain.live : chain.callboard) }, ledger: e.ledger, txHash: e.hash,
          ledgerClosedAt: new Date(clock(e.ledger)).toISOString(),
          topic: e.topic, value: e.value,
        })),
        latestLedger: rpc.latest,
        // Points just after the last event given, or at the end of what was looked through.
        cursor: all.length > some.length ? `${last * 2 ** 32}-${last === from ? skip + some.length : some.filter((e) => e.ledger === last).length}` : `${end * 2 ** 32}-0`,
      }
    },
  },
}))
vi.mock('../list', () => ({ readBets: async () => [{ id: 7n, question: 'Aston Villa to beat Leeds', key: 'EPL:40187:home:epl' }, { id: 9n, question: 'Another match', key: 'EPL:401878:home:epl' }] }))
const { forgetHistory, latest, latestOn, readHistory } = await import('../history')

const WHO = 'GCJIPCKZFNMDRNTIFDSIG47HMJGZIVR4NEWIBVOVWKVKGBHEC3I4BZ4T'
const OTHER = 'GCKQPZH7B37MNB4B6BI4VYMSDY6RSDJHK3JALOQEZKTE7UNF3E2DDVNZ'
const event = (of: Fake['of'], name: string, ledger: number, value: Record<string, unknown>, id = 7n, who = WHO): Fake => ({
  of, ledger, hash: `tx${ledger}`, value: nativeToScVal(value),
  topic: [nativeToScVal(name, { type: 'symbol' }), nativeToScVal(id, { type: 'u64' }), nativeToScVal(who, { type: 'address' })],
})
const buy = (ledger: number) => event('bet', 'live_trade', ledger, { buy: true, yes: false, amount: 5n, shares: 9n, price: 5_500n })
const read = () => { vi.setSystemTime(clock(rpc.latest)); forget('history'); return readHistory() }
const ledgers = async () => (await read()).map((e) => e.ledger)

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); forgetHistory(); Object.assign(rpc, { events: [], latest: LAST, page: 1_000, calls: [], fail: false }) })
afterEach(() => { vi.useRealTimers() })

it('reads bets, sales and payouts of both contracts', async () => {
  rpc.events = [
    buy(140_000),
    event('bet', 'paid', 140_001, { amount: 12n }),
    event('market', 'trade', 140_002, { buy: false, yes: true, amount: 3n, shares: 4n, fee: 1n, price_yes_bps: 5_000n }),
    event('market', 'redeemed', 140_003, { payout: 8n }),
    event('bet', 'opened', 140_004, { key: 'x' }),
    event('bet', 'trade', 140_005, { buy: true, yes: true, amount: 1n, shares: 1n }), // that name belongs to the other contract
  ]
  const base = { id: 7n, who: WHO, time: expect.any(Number) }
  expect(await read()).toEqual([
    { ...base, of: 'bet', kind: 'trade', ledger: 140_000, hash: 'tx140000', buy: true, yes: false, amount: 5n, shares: 9n },
    { ...base, of: 'bet', kind: 'paid', ledger: 140_001, hash: 'tx140001', amount: 12n },
    { ...base, of: 'market', kind: 'trade', ledger: 140_002, hash: 'tx140002', buy: false, yes: true, amount: 3n, shares: 4n },
    { ...base, of: 'market', kind: 'paid', ledger: 140_003, hash: 'tx140003', amount: 8n },
  ])
})

it('misses nothing and repeats nothing, wherever the pages end', async () => {
  // Around the edges of each stretch it reads, and more than one page in a single ledger.
  const all = [100_120, 110_119, 110_120, 120_119, 120_120, 130_120, 130_500, 130_500, 130_500, 140_121, 144_999, LAST]
  rpc.events = all.map(buy)
  rpc.page = 2
  expect(await ledgers()).toEqual(all)
})

it('then reads only what is new, even from a server a few ledgers behind', async () => {
  rpc.events = [buy(120_000), buy(LAST)]
  await read()
  rpc.calls = []; rpc.latest = LAST - 3
  expect(await ledgers()).toEqual([120_000, LAST])
  rpc.latest = LAST + 20
  rpc.events = [...rpc.events, buy(LAST + 1), buy(LAST + 20)]
  expect(await ledgers()).toEqual([120_000, LAST, LAST + 1, LAST + 20])
  expect(rpc.calls).toHaveLength(2)
})

it('catches up after a long quiet time', async () => {
  rpc.events = [buy(LAST)]
  await read()
  rpc.latest = LAST + 25_000
  rpc.events = [...rpc.events, buy(LAST + 9_000), buy(LAST + 24_000)]
  expect(await ledgers()).toEqual([LAST, LAST + 9_000, LAST + 24_000])
})

it('drops what is older than a week', async () => {
  rpc.events = [buy(OLDEST + 500), buy(LAST)]
  await read()
  rpc.latest = OLDEST + 500 + 121_500
  expect(await ledgers()).toEqual([LAST])
})

it('a failed read is an error, never an empty history, and loses nothing', async () => {
  rpc.events = [buy(LAST)]
  rpc.fail = true
  await expect(read()).rejects.toThrow('fetch failed')
  rpc.fail = false
  await read()
  rpc.fail = true
  await expect(read()).rejects.toThrow('fetch failed')
  rpc.fail = false
  expect(await ledgers()).toEqual([LAST])
})

it('tells the newest first, of everyone or of one person, and names the bet', async () => {
  const trade = { buy: true, yes: true, amount: 1n, shares: 1n }
  rpc.events = [
    event('bet', 'live_trade', 140_000, trade), event('bet', 'live_trade', 140_001, trade, 7n, OTHER),
    event('market', 'trade', 140_002, trade), event('bet', 'live_trade', 140_003, trade, 8n),
  ]
  await read()
  const all = await latest(3)
  expect(all.map((e) => e.ledger)).toEqual([140_003, 140_002, 140_001])
  // A market has its own numbers, so it must not get the name of the bet with the same one.
  expect(all.map((e) => e.question)).toEqual([undefined, undefined, 'Aston Villa to beat Leeds'])
  expect((await latest(3, OTHER)).map((e) => e.ledger)).toEqual([140_001])
  await expect(latest(3, 'GABC')).rejects.toMatchObject({ status: 400 })
})

it('tells what happened on one match, and leaves out other matches and markets with the same number', async () => {
  const trade = { buy: true, yes: true, amount: 1n, shares: 1n }
  rpc.events = [
    event('bet', 'live_trade', 140_000, trade), event('market', 'trade', 140_001, trade), event('bet', 'live_trade', 140_002, trade, 9n),
    event('bet', 'live_trade', 140_003, trade, 7n, OTHER), event('bet', 'paid', 140_004, { amount: 12n }),
  ]
  await read()
  expect((await latestOn('EPL:40187', 25)).map((e) => [e.ledger, e.question])).toEqual([140_004, 140_003, 140_000].map((l) => [l, 'Aston Villa to beat Leeds']))
  expect((await latestOn('EPL:40187', 2)).map((e) => e.ledger)).toEqual([140_004, 140_003])
  expect(await latestOn('EPL:4018', 25)).toEqual([])
})
