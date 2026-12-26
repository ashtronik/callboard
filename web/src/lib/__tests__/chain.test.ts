import { expect, it, vi } from 'vitest'
import type { Wallet } from '../wallet'

const made = vi.hoisted(() => [] as Record<string, unknown>[])
const Client = vi.hoisted(() => class { constructor(o: Record<string, unknown>) { made.push(o) } })
vi.mock('../../contracts/callboard', () => ({ Client }))
vi.mock('../../contracts/tusd', () => ({ Client }))
const { callboard, fetchTrades, server, tusdToken } = await import('../chain')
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
