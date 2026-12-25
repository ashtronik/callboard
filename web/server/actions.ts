// Contract calls the server makes on behalf of a signed-in user, from their
// app wallet. Each action is whitelisted and its arguments are validated, so
// a session can only do what the user could do in the UI, for themselves.
import type { Keypair } from '@stellar/stellar-sdk'
import { callboardAs, tusdAs } from './chain.js'
import { HttpError } from './http.js'
import { sendTx } from './send.js'

type Args = Record<string, unknown>

const MAX_AMOUNT = 1_000_000n * 10_000_000n // 1M tUSD per call

function big(v: unknown, name: string, { min = 0n, max = MAX_AMOUNT } = {}): bigint {
  let b: bigint
  try {
    b = BigInt(String(v))
  } catch {
    throw new HttpError(400, `${name} must be a whole number.`)
  }
  if (b < min || b > max) throw new HttpError(400, `${name} is out of range.`)
  return b
}

function bool(v: unknown, name: string): boolean {
  if (typeof v !== 'boolean') throw new HttpError(400, `${name} must be true or false.`)
  return v
}

function str(v: unknown, name: string, max: number): string {
  if (typeof v !== 'string' || v.length > max) throw new HttpError(400, `${name} is invalid.`)
  return v
}

const OUTCOMES = ['Yes', 'No', 'Invalid'] as const

export async function runAction(app: Keypair, action: string, a: Args) {
  const me = app.publicKey()
  const cb = () => callboardAs(app)
  const id = () => big(a.id, 'id', { min: 1n, max: 10n ** 12n })
  switch (action) {
    case 'buy':
      return sendTx(() => cb().buy({ trader: me, id: id(), yes: bool(a.yes, 'yes'), amount: big(a.amount, 'amount', { min: 1n }), min_shares: big(a.min_shares, 'min_shares') }))
    case 'sell':
      return sendTx(() => cb().sell({ trader: me, id: id(), yes: bool(a.yes, 'yes'), shares: big(a.shares, 'shares', { min: 1n }), min_out: big(a.min_out, 'min_out') }))
    case 'redeem':
      return sendTx(() => cb().redeem({ user: me, id: id() }))
    case 'claim_pool':
      return sendTx(() => cb().claim_pool({ id: id() }))
    case 'claim_creator_fees':
      return sendTx(() => cb().claim_creator_fees({ creator: me }))
    case 'settle_price':
      return sendTx(() => cb().settle_price({ id: id() }))
    case 'finalize':
      return sendTx(() => cb().finalize({ id: id() }))
    case 'propose': {
      const o = str(a.outcome, 'outcome', 10)
      if (!OUTCOMES.includes(o as (typeof OUTCOMES)[number])) throw new HttpError(400, 'outcome is invalid.')
      return sendTx(() => cb().propose({ proposer: me, id: id(), outcome: { tag: o as (typeof OUTCOMES)[number], values: undefined } }))
    }
    case 'dispute':
      return sendTx(() => cb().dispute({ disputer: me, id: id() }))
    case 'faucet':
      return sendTx(() => tusdAs(app).faucet({ to: me }))
    case 'create_market': {
      const kind = a.kind as { tag?: string; values?: [{ asset?: string; strike?: unknown; above?: unknown }] }
      let k
      if (kind?.tag === 'Event') k = { tag: 'Event' as const, values: undefined }
      else if (kind?.tag === 'Price' && kind.values?.[0]) {
        const p = kind.values[0]
        k = { tag: 'Price' as const, values: [{ asset: str(p.asset, 'asset', 8), strike: big(p.strike, 'strike', { min: 1n, max: 10n ** 30n }), above: bool(p.above, 'above') }] as const }
      } else throw new HttpError(400, 'kind is invalid.')
      return sendTx(() => cb().create_market({
        creator: me,
        question: str(a.question, 'question', 200),
        category: str(a.category, 'category', 32),
        rules: str(a.rules, 'rules', 1200),
        source: str(a.source ?? '', 'source', 300),
        group: '',
        image: '',
        close_time: big(a.close_time, 'close_time', { min: 1n, max: 10n ** 12n }),
        kind: k as never,
        seed: big(a.seed, 'seed', { min: 1n }),
        yes_bps: big(a.yes_bps, 'yes_bps', { min: 500n, max: 9500n }),
      }))
    }
    default:
      throw new HttpError(400, 'Unknown action.')
  }
}
