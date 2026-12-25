// Server-side Stellar access: typed contract clients signed by a given key.
import { Contract, nativeToScVal, scValToNative, xdr, type Keypair } from '@stellar/stellar-sdk'
import { basicNodeSigner } from '@stellar/stellar-sdk/contract'
import { Client as AccountsClient } from '../src/contracts/accounts.js'
import { Client as CallboardClient } from '../src/contracts/callboard.js'
import { Client as LiveClient, type Holding } from '../src/contracts/live.js'
import { Client as TusdClient } from '../src/contracts/tusd.js'
import { chain } from './env.js'
import { server } from './send.js'

function opts(kp: Keypair, contractId: string) {
  return {
    contractId,
    rpcUrl: chain.rpcUrl,
    server,
    networkPassphrase: chain.networkPassphrase,
    publicKey: kp.publicKey(),
    ...basicNodeSigner(kp, chain.networkPassphrase),
  }
}

/**
 * Read-only clients: simulations only, nothing is ever signed. They name no
 * account, which saves a look-up per read that now and then fails.
 */
const readOpts = (contractId: string) => ({ contractId, rpcUrl: chain.rpcUrl, server, networkPassphrase: chain.networkPassphrase })
export const callboardReader = () => new CallboardClient(readOpts(chain.callboard))
export const liveReader = () => new LiveClient(readOpts(chain.live))

export const accountsAs = (kp: Keypair) => new AccountsClient(opts(kp, chain.accounts))
export const callboardAs = (kp: Keypair) => new CallboardClient(opts(kp, chain.callboard))
export const liveAs = (kp: Keypair) => new LiveClient(opts(kp, chain.live))
export const tusdAs = (kp: Keypair) => new TusdClient(opts(kp, chain.tusd))

export const tusdBalance = async (who: string): Promise<bigint> => (await new TusdClient(readOpts(chain.tusd)).balance({ id: who })).result

/** One person on one bet. */
export interface Held { id: bigint; who: string }
/** Stellar answers for at most this many entries at once. */
const MAX_ENTRIES = 200

/** What each of these people holds, straight from the contract's storage. */
export async function readHoldings(list: Held[]): Promise<(Holding | undefined)[]> {
  const contract = new Contract(chain.live).address().toScAddress()
  const keys = list.map(({ id, who }) => xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract,
    key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Holding'), nativeToScVal(id, { type: 'u64' }), nativeToScVal(who, { type: 'address' })]),
    durability: xdr.ContractDataDurability.persistent,
  })))
  const groups: xdr.LedgerKey[][] = []
  for (let i = 0; i < keys.length; i += MAX_ENTRIES) groups.push(keys.slice(i, i + MAX_ENTRIES))
  const found = new Map<string, Holding>()
  for (const { entries } of await Promise.all(groups.map((g) => server.getLedgerEntries(...g)))) for (const { val } of entries) {
    if (val.type !== 'contractData') continue
    const [, id, who] = scValToNative(val.contractData.key) as [string, bigint, string]
    found.set(`${id}:${who}`, scValToNative(val.contractData.val) as Holding)
  }
  return list.map(({ id, who }) => found.get(`${id}:${who}`))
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
