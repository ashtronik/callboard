// Identity → opaque user id, and user id → app wallet key (testnet).
import { createHmac, hkdfSync } from 'node:crypto'
import { Keypair } from '@stellar/stellar-sdk'
import { env } from './env.js'

/** Opaque 32-byte user id for a sign-in identity, e.g. ("google", sub). */
export function userIdFor(provider: string, subject: string): Buffer {
  return createHmac('sha256', env.userIdPepper).update(`${provider}:${subject}`).digest()
}

/**
 * The user's app wallet key. It is derived on the server from a master
 * secret and the user id, never stored and never sent to the browser.
 * This is a custodial testnet design; a mainnet version would move keys to
 * a KMS/HSM or to per-user smart accounts.
 */
export function appWalletFor(userId: Buffer): Keypair {
  const seed = Buffer.from(hkdfSync('sha256', env.appWalletMaster, 'callboard-app-wallet-v1', userId, 32))
  return Keypair.fromRawEd25519Seed(seed)
}

export function adminKeypair(): Keypair {
  return Keypair.fromSecret(env.adminSecret)
}
