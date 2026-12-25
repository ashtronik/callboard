import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import { Keypair } from '@stellar/stellar-sdk'
import { newNonce, quoteBytes, signQuote, type Quote } from '../quote'

const q: Quote = {
  contract: 'CCMD63MVNIEZ6ORQ7OLGLJHGKZ73PREKUSWK7MI5UZ2QPPK75DQ7I34R',
  who: 'GACRFYLZHWJLHAOIIFUV5OWNTNK5SHP4YRAZQ7UIK4Z6Q64EWXUR3IQ6',
  id: 9_007_199_254_740_993n,
  buy: true,
  yes: false,
  qty: 100_000_000n,
  price: 6_400n,
  round: 3,
  until: 1_800_000_010n,
  nonce: 18_446_744_073_709_551_615n,
}

// The contract's own test (contracts/live/src/test.rs) checks the same file.
it('writes a price as exactly the bytes the contract checks', () => {
  const expected = readFileSync(resolve(__dirname, '../../../contracts/live/quote.hex'), 'utf8').trim()
  expect(quoteBytes(q).toString('hex')).toBe(expected)
})

it('signs with the price key, and any change breaks the signature', () => {
  const key = Keypair.random()
  const sig = signQuote(key, q)
  expect(sig.length).toBe(64)
  expect(key.verify(quoteBytes(q), sig)).toBe(true)
  expect(key.verify(quoteBytes({ ...q, price: 1_000n }), sig)).toBe(false)
  expect(key.verify(quoteBytes({ ...q, who: Keypair.random().publicKey() }), sig)).toBe(false)
})

it('never repeats a price number', () => {
  expect(new Set(Array.from({ length: 1_000 }, newNonce)).size).toBe(1_000)
})
