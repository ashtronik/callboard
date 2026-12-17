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

// Friendbot takes ~9 s, so a test account is funded in the background as soon
// as the sign-in dialog opens. It is kept in memory only and saved to this
// browser only if the person actually picks "Try as a guest".
let prepared: Promise<Keypair> | null = null

async function fundNew(): Promise<Keypair> {
  const kp = Keypair.random()
  const res = await fetch(`${config.friendbotUrl}?addr=${encodeURIComponent(kp.publicKey())}`)
  if (!res.ok) throw new Error('Friendbot could not fund the test wallet. Try again in a minute.')
  return kp
}

/** Starts funding a guest account in the background (once per page load). */
export function prepareGuest() {
  if (loadWallet() || prepared) return
  prepared = fundNew()
  prepared.catch(() => { prepared = null })
}

/** Creates a new wallet (using the prepared one if ready), funds it with testnet XLM and saves it. */
export async function createWallet(): Promise<Wallet> {
  const p = prepared ?? fundNew()
  prepared = null
  const kp = await p.catch(() => fundNew())
  localStorage.setItem(STORAGE_KEY, kp.secret())
  return fromSecret(kp.secret())
}

export function forgetWallet() {
  localStorage.removeItem(STORAGE_KEY)
}
