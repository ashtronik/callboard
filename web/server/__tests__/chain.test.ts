import { Keypair, rpc, type Transaction } from '@stellar/stellar-sdk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { server } from '../send'

const made = vi.hoisted(() => [] as Record<string, unknown>[])
vi.mock('../../src/contracts/live', () => ({ Client: class { constructor(o: Record<string, unknown>) { made.push(o) } } }))
vi.mock('../../src/contracts/callboard', () => ({ Client: class { constructor(o: Record<string, unknown>) { made.push(o) } } }))
const { callboardReader, liveAs, liveReader } = await import('../chain')

it('reads name no account, so a failed account look-up can never stop one', () => {
  callboardReader(); liveReader()
  expect(made).toHaveLength(2)
  for (const o of made) expect(o.publicKey).toBeUndefined()
})

describe('when Stellar is too busy to answer', () => {
  const busy = { code: -32004, message: 'preflight queue full; retry later' }
  const ask = vi.spyOn(rpc.Server.prototype, 'simulateTransaction')
  const question = {} as Transaction
  beforeEach(() => { ask.mockReset(); vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('asks again a moment later, for every contract call', async () => {
    for (const make of [callboardReader, liveReader, () => liveAs(Keypair.random())]) {
      made.length = 0; make()
      expect(made[0].server).toBe(server)
    }
    ask.mockRejectedValueOnce(busy).mockRejectedValueOnce(busy).mockResolvedValueOnce('answer' as never)
    const answer = server.simulateTransaction(question)
    await vi.advanceTimersByTimeAsync(299)
    expect(ask).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(701)
    expect(await answer).toBe('answer')
    expect(ask).toHaveBeenCalledTimes(3)
  })
  it('stops after five tries', async () => {
    ask.mockRejectedValue(busy)
    const answer = expect(server.simulateTransaction(question)).rejects.toBe(busy)
    await vi.advanceTimersByTimeAsync(5_500)
    await answer
    expect(ask).toHaveBeenCalledTimes(5)
  })
  it.each([new Error('no such contract'), { code: -32602, message: 'invalid params' }])('does not repeat any other failure', async (other) => {
    ask.mockRejectedValue(other)
    await expect(server.simulateTransaction(question)).rejects.toBe(other)
    expect(ask).toHaveBeenCalledTimes(1)
  })
})
