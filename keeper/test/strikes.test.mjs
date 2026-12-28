import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { hasDaily, hasLadder, LADDERS, roundStrike } from '../strikes.mjs'

const price = (asset, close, over = {}) => ({ kind: { tag: 'Price', values: [{ asset }] }, close_time: BigInt(close), creator: 'KEEPER', resolution: { tag: 'Pending' }, ...over })
const now = Date.UTC(2026, 11, 27, 18) / 1000

// Until Dec 27, 2026 the year-end ladder counted as today's market, so no daily one was opened.
test('a ladder weeks away does not stop the daily market', () => {
  assert.equal(hasDaily([price('BTC', now + 4 * 86_400)], 'BTC', now), false)
  assert.equal(hasDaily([price('BTC', now + 26 * 3600)], 'BTC', now), true)
  assert.equal(hasDaily([price('BTC', now + 26 * 3600)], 'ETH', now), false)
  assert.equal(hasDaily([price('BTC', now + 2 * 3600)], 'BTC', now), false)
  assert.equal(hasDaily([price('BTC', now + 26 * 3600, { resolution: { tag: 'Final' } })], 'BTC', now), false)
})

test('a ladder is opened once, whatever other people open', () => {
  const { close } = LADDERS[1]
  assert.equal(hasLadder([price('BTC', close)], 'BTC', close, 'KEEPER'), true)
  assert.equal(hasLadder([price('BTC', close, { creator: 'SOMEBODY' })], 'BTC', close, 'KEEPER'), false)
  assert.equal(hasLadder([price('BTC', close)], 'BTC', LADDERS[2].close, 'KEEPER'), false)
})

test('ladder rungs stay apart after rounding', () => {
  for (const { steps } of LADDERS) {
    for (const [feed, px] of [['BTC', 43_000], ['ETH', 1_333], ['XLM', 0.1187]]) {
      const strikes = steps[feed].map((s) => roundStrike(px * (1 + s)))
      assert.equal(new Set(strikes).size, strikes.length, feed)
    }
  }
})

test('hand-picked markets fit the contract and say where their price comes from', () => {
  const list = JSON.parse(readFileSync(new URL('../../markets/curated.json', import.meta.url)))
  assert.equal(new Set(list.map((c) => c.question)).size, list.length)
  for (const c of list) {
    const bytes = (s) => Buffer.byteLength(s)
    assert.ok(bytes(c.question) <= 200 && bytes(c.rules) <= 1200 && bytes(c.source) <= 300, c.question)
    assert.ok(c.yes_bps >= 500 && c.yes_bps <= 9500, c.question)
    // The first ones were opened before evidence was kept.
    if (c.evidence) assert.ok(c.evidence.signals.length && c.evidence.sources.every((s) => s.url.startsWith('https://')), c.question)
  }
})
