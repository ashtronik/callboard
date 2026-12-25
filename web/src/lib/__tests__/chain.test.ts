import { expect, it, vi } from 'vitest'
import type { Wallet } from '../wallet'

const made = vi.hoisted(() => [] as Record<string, unknown>[])
const Client = vi.hoisted(() => class { constructor(o: Record<string, unknown>) { made.push(o) } })
vi.mock('../../contracts/callboard', () => ({ Client }))
vi.mock('../../contracts/tusd', () => ({ Client }))
const { callboard, server, tusdToken } = await import('../chain')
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
