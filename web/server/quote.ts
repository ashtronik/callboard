// A signed price for one live bet. The contract (contracts/live) checks the
// signature over exactly these bytes, so any change to a field breaks it.
import { randomBytes } from 'node:crypto'
import { Address, Keypair, nativeToScVal, scValToNative, xdr } from '@stellar/stellar-sdk'
import type { Quote } from '../src/contracts/live.js'

export type { Quote }

/** How each field is written; Stellar wants map keys in alphabetical order. */
const FIELDS: [keyof Quote, (q: Quote) => xdr.ScVal][] = [
  ['buy', (q) => xdr.ScVal.scvBool(q.buy)],
  ['contract', (q) => Address.fromString(q.contract).toScVal()],
  ['id', (q) => nativeToScVal(q.id, { type: 'u64' })],
  ['nonce', (q) => nativeToScVal(q.nonce, { type: 'u64' })],
  ['price', (q) => nativeToScVal(q.price, { type: 'i128' })],
  ['qty', (q) => nativeToScVal(q.qty, { type: 'i128' })],
  ['round', (q) => nativeToScVal(q.round, { type: 'u32' })],
  ['until', (q) => nativeToScVal(q.until, { type: 'u64' })],
  ['who', (q) => Address.fromString(q.who).toScVal()],
  ['yes', (q) => xdr.ScVal.scvBool(q.yes)],
]

export function quoteBytes(q: Quote): Buffer {
  const entries = FIELDS.map(([key, val]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val: val(q) }))
  return Buffer.from(xdr.ScVal.scvMap(entries).toXDR())
}

export const signQuote = (key: Keypair, q: Quote): Buffer => Buffer.from(key.sign(quoteBytes(q)))

/** A random 64-bit number; the contract accepts each one once. */
export const newNonce = (): bigint => randomBytes(8).readBigUInt64BE()

export const readQuote = (bytes: Buffer): Quote => scValToNative(xdr.ScVal.fromXDR(bytes)) as Quote
