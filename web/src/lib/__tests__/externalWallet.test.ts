// A wallet on another network must be told so before it is asked to sign.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const kit = vi.hoisted(() => ({ init: vi.fn(), getNetwork: vi.fn(), signTransaction: vi.fn() }))
vi.mock('@creit.tech/stellar-wallets-kit/sdk', () => ({ StellarWalletsKit: kit }))
vi.mock('@creit.tech/stellar-wallets-kit/modules/utils', () => ({ defaultModules: () => [] }))
vi.mock('@creit.tech/stellar-wallets-kit/types', () => ({ Networks: { TESTNET: 'Test SDF Network ; September 2015', PUBLIC: 'Public Global Stellar Network ; September 2015' } }))

import { config } from '../config'
import { explainError } from '../chain'
import { signWithExternal } from '../externalWallet'

const sign = () => signWithExternal('XDR', 'GWHO')

beforeEach(() => {
  vi.useRealTimers()
  kit.getNetwork.mockReset(); kit.signTransaction.mockReset().mockResolvedValue({ signedTxXdr: 'SIGNED' })
})

describe('signing with an outside wallet', () => {
  it('never asks a wallet on another network to sign, and says what to do', async () => {
    kit.getNetwork.mockResolvedValue({ networkPassphrase: 'Public Global Stellar Network ; September 2015' })
    const e = await sign().catch((x) => x)
    expect(e.code).toBe('wrong_network')
    expect(explainError(e)).toBe('Your wallet is not on Testnet, so nothing was sent. Switch it to Testnet, then try again.')
    expect(kit.signTransaction).not.toHaveBeenCalled()
  })
  it('signs on the right network', async () => {
    kit.getNetwork.mockResolvedValue({ networkPassphrase: config.networkPassphrase })
    expect(await sign()).toBe('SIGNED')
  })
  it('still signs with a wallet that cannot tell its network', async () => {
    kit.getNetwork.mockRejectedValue(new Error('not supported'))
    expect(await sign()).toBe('SIGNED')
  })
  it('does not wait forever for a wallet that never answers', async () => {
    vi.useFakeTimers()
    kit.getNetwork.mockReturnValue(new Promise(() => {}))
    const done = sign()
    await vi.advanceTimersByTimeAsync(3_000)
    expect(await done).toBe('SIGNED')
  })
})
