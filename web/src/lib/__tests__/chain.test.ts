import { Buffer } from 'buffer'
import { contract } from '@stellar/stellar-sdk'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../account'
import type { Wallet } from '../wallet'

const made = vi.hoisted(() => [] as Record<string, unknown>[])
const Client = vi.hoisted(() => class { constructor(o: Record<string, unknown>) { made.push(o) } })
vi.mock('../../contracts/callboard', () => ({ Client }))
vi.mock('../../contracts/tusd', () => ({ Client }))
const { callboard, explainError, fetchTrades, sendWithRetry, server, tusdToken, UNSURE } = await import('../chain')
const { PatientServer } = await import('../patient')

it('reads name no account, so a failed account look-up can never stop one', () => {
  callboard(); tusdToken()
  expect(made).toHaveLength(2)
  for (const o of made) expect(o.publicKey).toBeUndefined()
})

it('a wallet is named when it has something to sign', () => {
  made.length = 0
  callboard({ publicKey: 'GABC' } as Wallet)
  expect(made[0].publicKey).toBe('GABC')
})

it('every call waits its turn when Stellar is busy', () => {
  made.length = 0
  callboard(); tusdToken(); callboard({ publicKey: 'GABC' } as Wallet)
  for (const o of made) expect(o.server).toBe(server)
  expect(server).toBeInstanceOf(PatientServer)
})

it('starts later when Stellar no longer keeps the first ledger asked for', async () => {
  const asked: number[] = []
  vi.spyOn(server, 'getLatestLedger').mockResolvedValue({ sequence: 6_445_602 } as never)
  vi.spyOn(server, 'getEvents').mockImplementation((async (q: { startLedger: number }) => {
    asked.push(q.startLedger)
    // Word for word what Stellar answered on Dec 26, 2026: a plain object, not an Error.
    if (q.startLedger < 6_324_643) throw { code: -32600, message: 'startLedger must be within the ledger range: 6324643 - 6445602' }
    return { events: [], latestLedger: 6_445_602, cursor: `${6_445_602n << 32n}-1` }
  }) as never)
  expect(await fetchTrades(undefined, 0)).toEqual([])
  expect(asked[0]).toBeLessThan(6_324_643)
  expect(asked[1]).toBe(6_324_663)
})
it('passes any other failure on, and never asks forever', async () => {
  const get = vi.spyOn(server, 'getEvents').mockImplementation((async () => { throw { code: -32600, message: 'startLedger must be within the ledger range: 6324643 - 6445602' } }) as never)
  get.mockClear()
  await expect(fetchTrades(undefined, 0)).rejects.toMatchObject({ code: -32600 })
  expect(get).toHaveBeenCalledTimes(2)
})

describe('sending from a wallet in this browser', () => {
  const HASH = 'ab'.repeat(32), SOON = () => Math.floor(Date.now() / 1000) + 300
  const signed = () => ({ hash: () => new Uint8Array(Buffer.from(HASH, 'hex')), timeBounds: { maxTime: String(SOON()) } })
  /** One prepared transaction: `send` is what happens after the signature, `sign` false when the wallet said no. */
  const prepared = (send: () => unknown, sign = true) => {
    const tx = { signed: undefined as unknown, options: { parseResultXdr: (v: unknown) => `read ${v}` }, signAndSend: vi.fn(async () => {
      if (!sign) throw new Error('User declined access')
      tx.signed = signed()
      return send() as { result: string }
    }) }
    return tx
  }
  const lost = () => { throw new TypeError('Failed to fetch') }
  const find = vi.spyOn(server, 'getTransaction')
  const status = (s: string, more = {}) => ({ status: s, latestLedgerCloseTime: '1', ...more }) as never
  const run = async (build: () => unknown) => {
    vi.useFakeTimers()
    try {
      let out: unknown
      sendWithRetry(async () => build() as never).then((v) => { out = v }, (e) => { out = e })
      for (let i = 0; i < 200 && out === undefined; i++) await vi.advanceTimersByTimeAsync(1_000)
      return out
    } finally { vi.useRealTimers() }
  }
  beforeEach(() => { find.mockReset() })

  it('sends once and gives the result', async () => {
    const build = vi.fn(() => prepared(() => ({ result: 'ok', sendTransactionResponse: { hash: 'h' } })))
    expect(await run(build)).toEqual({ result: 'ok', hash: 'h' })
    expect(build).toHaveBeenCalledTimes(1)
  })
  it('never sends a second one while the first can still land', async () => {
    find.mockResolvedValueOnce(status('NOT_FOUND')).mockResolvedValue(status('SUCCESS', { returnValue: 7 }))
    const build = vi.fn(() => prepared(lost))
    expect(await run(build)).toEqual({ result: 'read 7', hash: HASH })
    expect(build).toHaveBeenCalledTimes(1)
  })
  it('says it does not know when Stellar stays silent', async () => {
    find.mockRejectedValue(new TypeError('Failed to fetch'))
    const build = vi.fn(() => prepared(lost)), e = await run(build)
    expect(e).toMatchObject({ code: 'unconfirmed' })
    expect(explainError(e)).toMatch(/can't tell.*Check your portfolio before/)
    expect(build).toHaveBeenCalledTimes(1)
  })
  it('sends again when the first can never land any more', async () => {
    find.mockResolvedValue(status('NOT_FOUND', { latestLedgerCloseTime: '99999999999' }))
    const build = vi.fn().mockReturnValueOnce(prepared(lost)).mockReturnValue(prepared(() => ({ result: 'second' })))
    expect(await run(build)).toMatchObject({ result: 'second' })
  })
  it('sends again when Stellar refused it at the door, or ran it and it failed', async () => {
    const refused = () => { throw new contract.SentTransaction.Errors.SendFailed('no') }
    const failed = () => Object.defineProperty({}, 'result', { get() { throw new Error('Transaction failed! Cannot parse result.') } })
    for (const first of [refused, failed]) {
      const build = vi.fn().mockReturnValueOnce(prepared(first)).mockReturnValue(prepared(() => ({ result: 'second' })))
      expect(await run(build)).toMatchObject({ result: 'second' })
    }
    expect(find).not.toHaveBeenCalled()
  })
  it('does not open the wallet again after a no', async () => {
    const build = vi.fn(() => prepared(() => ({ result: 'x' }), false)), e = await run(build)
    expect(build).toHaveBeenCalledTimes(1)
    expect(explainError(e)).toBe('You cancelled it in your wallet. Nothing was sent.')
  })
})

describe('what a person is told about a failure', () => {
  it.each([
    [new ApiError('Error(Contract, #4)', 409, 'contract_4'), 'This market is closed for trading.'],
    [new ApiError("Stellar hasn't confirmed this yet. Check your bets before trying again.", 504, 'unconfirmed'), "Stellar hasn't confirmed this yet. Check your bets before trying again."],
    [new ApiError('You are offline, so nothing was sent.', 503, 'offline'), 'You are offline, so nothing was sent.'],
    [new ApiError('Sign in to continue.', 401, 'signed_out'), 'Sign in to continue.'],
    [new ApiError('Request failed.', 500), UNSURE],
    [new TypeError('Failed to fetch'), UNSURE],
    [new Error('anything else'), 'The transaction failed. Check your balance and try again.'],
  ])('%s', (e, said) => expect(explainError(e)).toBe(said))
})
