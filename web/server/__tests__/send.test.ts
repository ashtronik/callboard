import type { AssembledTransaction } from '@stellar/stellar-sdk/contract'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { network, sendTx } from '../send'

const START = 1_800_000_000

/** A pretend Stellar: one block every 5 s, starting at block 100. */
function world(plan: {
  /** What each send answers; the last one repeats. */
  send?: (string | Error)[]
  /** The block each built transaction lands in, 'failed', or never. */
  lands?: (number | 'failed' | 'never')[]
  /** The block in which another transaction takes the first one's number. */
  replacedIn?: number
  /** How many blocks behind the part of Stellar that finds transactions is. */
  behind?: number
  offline?: boolean
}) {
  let built = 0, sent = 0
  const now = () => Math.floor(Date.now() / 1000)
  const block = () => 100 + Math.floor((now() - START) / 5)
  const build = async () => {
    const n = ++built
    return {
      sign: async () => {},
      signed: { hash: () => new Uint8Array([n]), sequence: String(n), source: 'G', timeBounds: { maxTime: String(now() + 30) } },
      options: { parseResultXdr: (v: unknown) => v },
    } as unknown as AssembledTransaction<string>
  }
  const net = {
    send: async () => {
      const step = (plan.send ?? ['PENDING'])[Math.min(sent++, (plan.send ?? ['PENDING']).length - 1)]
      if (step instanceof Error) throw step
      return { status: step }
    },
    find: async (hash: string) => {
      if (plan.offline) throw new Error('fetch failed')
      const n = parseInt(hash, 16)
      const lands = plan.lands?.[n - 1] ?? 100
      const known = block() - (plan.behind ?? 0)
      const seen = { latestLedger: known, latestLedgerCloseTime: now() }
      if (lands === 'failed') return { status: 'FAILED', ...seen }
      if (lands === 'never' || known < lands) return { status: 'NOT_FOUND', ...seen }
      return { status: 'SUCCESS', returnValue: `result ${n}`, ...seen }
    },
    lastUsed: async () => ({ sequence: plan.replacedIn !== undefined && block() >= plan.replacedIn ? 1n : 0n, ledger: block() }),
  } as unknown as typeof network
  return { build, net, counts: () => ({ built, sent }) }
}

async function run(w: ReturnType<typeof world>) {
  const settled = sendTx(w.build, w.net).then((r) => r.result, (e) => e.code ?? e.message)
  await vi.runAllTimersAsync()
  return { outcome: await settled, seconds: Math.floor(Date.now() / 1000) - START, ...w.counts() }
}

describe('sending a transaction', () => {
  beforeEach(() => { vi.useFakeTimers({ now: START * 1000 }); vi.spyOn(console, 'error').mockImplementation(() => {}) })
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

  it('returns the result from the block it landed in', async () => {
    expect(await run(world({ lands: [101] }))).toMatchObject({ outcome: 'result 1', built: 1, sent: 1 })
  })
  it('waits its turn while the account is busy, then gives up', async () => {
    expect(await run(world({ send: ['TRY_AGAIN_LATER', 'TRY_AGAIN_LATER', 'PENDING'] }))).toMatchObject({ outcome: 'result 3' })
    expect(await run(world({ send: ['TRY_AGAIN_LATER'] }))).toMatchObject({ outcome: 'busy' })
  })
  it('starts again within seconds when another transaction took its place', async () => {
    const r = await run(world({ lands: ['never', 102], replacedIn: 101 }))
    expect(r).toMatchObject({ outcome: 'result 2', built: 2 })
    expect(r.seconds).toBeLessThan(15)
  })
  it('does not start again when its own number was used by itself', async () => {
    expect(await run(world({ lands: [101], replacedIn: 101 }))).toMatchObject({ outcome: 'result 1', built: 1 })
    expect(await run(world({ lands: [101], replacedIn: 101, behind: 1 }))).toMatchObject({ outcome: 'result 1', built: 1 })
  })
  it('starts again once its time has run out', async () => {
    expect(await run(world({ lands: ['never', 107] }))).toMatchObject({ outcome: 'result 2', built: 2 })
  })
  it('sends the same transaction again, not a new one, when the answer is lost', async () => {
    expect(await run(world({ send: [new Error('fetch failed'), 'DUPLICATE'] }))).toMatchObject({ outcome: 'result 1', built: 1, sent: 2 })
  })
  it('says so, and sends nothing new, when it cannot find out', async () => {
    expect(await run(world({ offline: true }))).toMatchObject({ outcome: 'unconfirmed', built: 1 })
  })
  it('tries three times when it keeps failing', async () => {
    expect(await run(world({ lands: ['failed', 'failed', 'failed'] }))).toMatchObject({ built: 3 })
    expect(await run(world({ send: ['ERROR'] }))).toMatchObject({ built: 3 })
  })
  it('sends nothing when nothing would change', async () => {
    const sign = vi.fn()
    const build = async () => ({ isReadCall: true, result: 0, sign }) as unknown as AssembledTransaction<number>
    const w = world({})
    expect(await sendTx(build, w.net)).toEqual({ result: 0, hash: '' })
    expect(sign).not.toHaveBeenCalled()
    expect(w.counts().sent).toBe(0)
  })
  it('takes a contract refusal as final', async () => {
    const build = vi.fn(async () => { throw new Error('HostError: Error(Contract, #106)') })
    await expect(sendTx(build)).rejects.toThrow('#106')
    expect(build).toHaveBeenCalledTimes(1)
  })
})
