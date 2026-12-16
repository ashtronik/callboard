// Server-side Stellar access: typed contract clients signed by a given key.
import { Keypair, rpc } from '@stellar/stellar-sdk'
import { basicNodeSigner } from '@stellar/stellar-sdk/contract'
import { Client as AccountsClient } from '../src/contracts/accounts.js'
import { Client as CallboardClient } from '../src/contracts/callboard.js'
import { Client as TusdClient } from '../src/contracts/tusd.js'
import { chain } from './env.js'

export const server = new rpc.Server(chain.rpcUrl)

function opts(kp: Keypair, contractId: string) {
  return {
    contractId,
    rpcUrl: chain.rpcUrl,
    networkPassphrase: chain.networkPassphrase,
    publicKey: kp.publicKey(),
    ...basicNodeSigner(kp, chain.networkPassphrase),
  }
}

/** Read-only client: simulations only, nothing is ever signed. */
export const callboardReader = () => new CallboardClient({ contractId: chain.callboard, rpcUrl: chain.rpcUrl, networkPassphrase: chain.networkPassphrase, publicKey: chain.readSource })

export const accountsAs = (kp: Keypair) => new AccountsClient(opts(kp, chain.accounts))
export const callboardAs = (kp: Keypair) => new CallboardClient(opts(kp, chain.callboard))
export const tusdAs = (kp: Keypair) => new TusdClient(opts(kp, chain.tusd))

/** Sign and send; rebuild once if state changed after simulation. */
export async function sendTx<T>(build: () => Promise<{ signAndSend: () => Promise<{ result: T; sendTransactionResponse?: { hash: string } }> }>) {
  let last: unknown
  for (let i = 0; i < 3; i++) {
    try {
      const sent = await (await build()).signAndSend()
      return { result: sent.result, hash: sent.sendTransactionResponse?.hash ?? '' }
    } catch (e) {
      last = e
      if (String((e as Error)?.message ?? e).includes('Error(Contract')) break
      await new Promise((r) => setTimeout(r, 1200))
    }
  }
  throw last
}

export async function accountExists(address: string): Promise<boolean> {
  try {
    await server.getAccount(address)
    return true
  } catch {
    return false
  }
}

export async function fundWithFriendbot(address: string) {
  const res = await fetch(`${chain.friendbot}?addr=${encodeURIComponent(address)}`)
  // 400 means already funded; anything else is a real failure.
  if (!res.ok && res.status !== 400) throw new Error(`friendbot ${res.status}`)
}

/** Contract error number from an SDK error, if it is one. */
export function contractError(e: unknown): number | null {
  const m = /Error\(Contract, #(\d+)\)/.exec(String((e as Error)?.message ?? e))
  return m ? Number(m[1]) : null
}
