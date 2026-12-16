import { beforeAll, describe, expect, it } from 'vitest'
import { Keypair, TransactionBuilder } from '@stellar/stellar-sdk'

beforeAll(() => {
  process.env.SESSION_SECRET = 'test-session-secret-0123456789abcdef'
})

describe('wallet link challenge', () => {
  it('accepts a signature from the wallet and rejects anything else', async () => {
    const { createChallenge, verifyChallenge } = await import('../link')
    const wallet = Keypair.random()
    const ch = await createChallenge(wallet.publicKey(), 'user-a')
    const tx = TransactionBuilder.fromXDR(ch.xdr, ch.networkPassphrase)
    // Sequence 0 source: the challenge can never be submitted to the network.
    expect((tx as { sequence: string }).sequence).toBe('0')
    tx.sign(wallet)
    await expect(verifyChallenge(tx.toXDR(), ch.token, 'user-a')).resolves.toBe(wallet.publicKey())
    // Another session cannot use this token.
    await expect(verifyChallenge(tx.toXDR(), ch.token, 'user-b')).rejects.toThrow(/another session/)
    // A signature from a different key is refused.
    const forged = TransactionBuilder.fromXDR(ch.xdr, ch.networkPassphrase)
    forged.sign(Keypair.random())
    await expect(verifyChallenge(forged.toXDR(), ch.token, 'user-a')).rejects.toThrow(/not from that wallet/)
  })

  it('rejects addresses that are not Stellar accounts', async () => {
    const { createChallenge } = await import('../link')
    await expect(createChallenge('not-an-address', 'u')).rejects.toThrow(/not a Stellar account/)
  })
})

describe('user ids and app wallets', () => {
  it('are stable per identity and distinct across identities', async () => {
    process.env.USER_ID_PEPPER = 'pepper'
    process.env.APP_WALLET_MASTER = 'master'
    const { userIdFor, appWalletFor } = await import('../keys')
    const a = userIdFor('google', '123')
    expect(userIdFor('google', '123').equals(a)).toBe(true)
    expect(userIdFor('google', '124').equals(a)).toBe(false)
    expect(userIdFor('dev', '123').equals(a)).toBe(false)
    expect(appWalletFor(a).publicKey()).toBe(appWalletFor(userIdFor('google', '123')).publicKey())
    expect(appWalletFor(a).publicKey()).not.toBe(appWalletFor(userIdFor('google', '124')).publicKey())
  })
})
