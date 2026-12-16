// Browser test wallet. A Stellar testnet key is created in this browser,
// stored in localStorage and funded by Friendbot. It only ever holds testnet
// XLM and tUSD, which have no value. Clearing site data removes it.
import { Keypair } from '@stellar/stellar-sdk'
import { basicNodeSigner } from '@stellar/stellar-sdk/contract'
import { config } from './config'

const STORAGE_KEY = 'callboard.testnet.secret'

export interface Wallet {
  publicKey: string
  signTransaction: ReturnType<typeof basicNodeSigner>['signTransaction']
  signAuthEntry: ReturnType<typeof basicNodeSigner>['signAuthEntry']
}

function fromSecret(secret: string): Wallet {
  const kp = Keypair.fromSecret(secret)
  const signer = basicNodeSigner(kp, config.networkPassphrase)
  return { publicKey: kp.publicKey(), ...signer }
}

/** Returns the saved wallet, or null if this browser has none yet. */
export function loadWallet(): Wallet | null {
  const secret = localStorage.getItem(STORAGE_KEY)
  return secret ? fromSecret(secret) : null
}

/** Creates a new wallet, funds it with testnet XLM and saves it. */
export async function createWallet(): Promise<Wallet> {
  const kp = Keypair.random()
  const res = await fetch(`${config.friendbotUrl}?addr=${encodeURIComponent(kp.publicKey())}`)
  if (!res.ok) throw new Error('Friendbot could not fund the test wallet. Try again in a minute.')
  localStorage.setItem(STORAGE_KEY, kp.secret())
  return fromSecret(kp.secret())
}

export function forgetWallet() {
  localStorage.removeItem(STORAGE_KEY)
}
