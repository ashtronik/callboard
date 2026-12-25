import { expect, it, vi } from 'vitest'

const made = vi.hoisted(() => [] as Record<string, unknown>[])
vi.mock('../../src/contracts/live', () => ({ Client: class { constructor(o: Record<string, unknown>) { made.push(o) } } }))
vi.mock('../../src/contracts/callboard', () => ({ Client: class { constructor(o: Record<string, unknown>) { made.push(o) } } }))
const { callboardReader, liveReader } = await import('../chain')

it('reads name no account, so a failed account look-up can never stop one', () => {
  callboardReader(); liveReader()
  expect(made).toHaveLength(2)
  for (const o of made) expect(o.publicKey).toBeUndefined()
})
