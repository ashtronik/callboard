// One vocabulary for every on-chain action, whoever signs it:
// - a Google account: the server signs from the user's app wallet (/api/tx)
// - an external wallet or the guest wallet: signed here in the browser.
// The arguments never include the acting address; it is always "me".
import type { SignTransaction } from '@stellar/stellar-sdk/contract'
import { Client as CallboardClient, type Kind, type Outcome } from '../contracts/callboard'
import { Client as TusdClient } from '../contracts/tusd'
import { config } from './config'
import { sendWithRetry } from './chain'
import { accountApi, needOnline } from './account'

export type ActionArgs = {
  buy: { id: bigint; yes: boolean; amount: bigint; min_shares: bigint }
  sell: { id: bigint; yes: boolean; shares: bigint; min_out: bigint }
  redeem: { id: bigint }
  claim_pool: { id: bigint }
  claim_creator_fees: Record<string, never>
  settle_price: { id: bigint }
  finalize: { id: bigint }
  propose: { id: bigint; outcome: Outcome['tag'] }
  dispute: { id: bigint }
  faucet: Record<string, never>
  create_market: {
    question: string; category: string; rules: string; source: string
    close_time: bigint; kind: Kind; seed: bigint; yes_bps: bigint
  }
}
export type ActionName = keyof ActionArgs

export interface LocalSigner {
  publicKey: string
  signTransaction: SignTransaction
}

export type Signer =
  | { kind: 'app'; address: string }
  | { kind: 'external'; address: string; local: LocalSigner }
  | { kind: 'guest'; address: string; local: LocalSigner }

function clients(s: LocalSigner) {
  const base = { rpcUrl: config.rpcUrl, networkPassphrase: config.networkPassphrase, publicKey: s.publicKey, signTransaction: s.signTransaction }
  return {
    cb: new CallboardClient({ ...base, contractId: config.callboardId }),
    tusd: new TusdClient({ ...base, contractId: config.tusdId }),
  }
}

async function local<N extends ActionName>(s: LocalSigner, name: N, a: ActionArgs[N]) {
  const { cb, tusd } = clients(s)
  const me = s.publicKey
  const A = <K extends ActionName>() => a as unknown as ActionArgs[K]
  switch (name) {
    case 'buy': return sendWithRetry(() => cb.buy({ trader: me, ...A<'buy'>() }))
    case 'sell': return sendWithRetry(() => cb.sell({ trader: me, ...A<'sell'>() }))
    case 'redeem': return sendWithRetry(() => cb.redeem({ user: me, ...A<'redeem'>() }))
    case 'claim_pool': return sendWithRetry(() => cb.claim_pool(A<'claim_pool'>()))
    case 'claim_creator_fees': return sendWithRetry(() => cb.claim_creator_fees({ creator: me }))
    case 'settle_price': return sendWithRetry(() => cb.settle_price(A<'settle_price'>()))
    case 'finalize': return sendWithRetry(() => cb.finalize(A<'finalize'>()))
    case 'propose': {
      const p = a as ActionArgs['propose']
      return sendWithRetry(() => cb.propose({ proposer: me, id: p.id, outcome: { tag: p.outcome, values: undefined } }))
    }
    case 'dispute': return sendWithRetry(() => cb.dispute({ disputer: me, ...A<'dispute'>() }))
    case 'faucet': return sendWithRetry(() => tusd.faucet({ to: me }))
    case 'create_market': return sendWithRetry(() => cb.create_market({ creator: me, group: '', image: '', ...A<'create_market'>() }))
  }
  throw new Error(`Unknown action ${name}`)
}

/** Runs an action as the given signer. Returns the contract result and tx hash. */
export async function perform<N extends ActionName>(signer: Signer, name: N, args: ActionArgs[N]): Promise<{ result: unknown; hash?: string }> {
  needOnline()
  if (signer.kind === 'app') {
    const r = await accountApi.tx(name, args as Record<string, unknown>)
    return { result: r.result, hash: r.hash }
  }
  return local(signer.local, name, args)
}
