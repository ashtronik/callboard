import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scoreProbs, footballModel, fitPoisson } from '../football.mjs'
import { demargin, consensus } from '../odds.mjs'
import { blend, toBps } from '../combine.mjs'
import { probAbove, annualVol } from '../price.mjs'
import { matchEstimate, priceEstimate, embedEstimate, extractEstimate } from '../index.mjs'

const sum = (o) => Object.values(o).reduce((a, x) => a + x, 0)

test('score probabilities sum to 1 and favour the stronger side', () => {
  const p = scoreProbs(2.2, 0.7)
  assert.ok(Math.abs(sum(p) - 1) < 1e-9)
  assert.ok(p.home > 0.6 && p.away < 0.15)
  const even = scoreProbs(1.3, 1.3)
  assert.ok(Math.abs(even.home - even.away) < 1e-9 && even.draw > 0.25)
})

test('toBps sums to exactly 10000 and respects bounds', () => {
  for (const probs of [{ a: 0.961, b: 0.039 }, { h: 0.333, d: 0.333, a: 0.334 }, { h: 0.999, d: 0.0005, a: 0.0005 }]) {
    const b = toBps(probs)
    assert.equal(sum(b), 10_000)
    for (const v of Object.values(b)) assert.ok(v >= 300 && v <= 9500, JSON.stringify(b))
  }
})

test('bookmaker margin is removed and consensus is the median', () => {
  const f = demargin({ home: 1.8, draw: 3.6, away: 4.5 })
  assert.ok(f.margin > 0)
  assert.ok(Math.abs(f.home + f.draw + f.away - 1) < 1e-9)
  const snap = { fetchedAt: 0, events: [{ home: 'Manchester City', away: 'Arsenal', kickoff: 1000, books: [
    { home: 1.8, draw: 3.6, away: 4.5 }, { home: 1.9, draw: 3.5, away: 4.2 }, { home: 2.5, draw: 3.4, away: 2.9 }] }] }
  const c = consensus(snap, { home: 'Man City', away: 'Arsenal', kickoff: 2000 })
  assert.equal(c.books, 3)
  assert.ok(Math.abs(sum(c.probs) - 1) < 1e-9)
  assert.equal(consensus(snap, { home: 'Chelsea', away: 'Arsenal', kickoff: 2000 }), null)
})

test('blend weights bookmakers by count, capped at 50%', () => {
  const m = { home: 0.6, draw: 0.25, away: 0.15 }
  assert.deepEqual(blend(m, null), m)
  const b = blend(m, { books: 20, probs: { home: 0.4, draw: 0.3, away: 0.3 } })
  assert.ok(Math.abs(b.home - 0.5) < 1e-9)
})

// A small synthetic league: A beats everyone, D loses to everyone.
function league() {
  const teams = ['A', 'B', 'C', 'D']
  const strength = { A: 2.4, B: 1.4, C: 1.4, D: 0.5 }
  const rows = []
  let t = 1_000_000
  for (let r = 0; r < 6; r++) for (const h of teams) for (const a of teams) if (h !== a) {
    rows.push({ home: h, away: a, kickoff: (t += 86400), homeScore: Math.round(strength[h] * 1.1), awayScore: Math.round(strength[a] * 0.9) })
  }
  return { rows, now: t + 86400 }
}

test('football model gives a heavy favourite, a close game and sums to 1', () => {
  const { rows, now } = league()
  const strong = footballModel({ home: 'A', away: 'D', kickoff: now + 3600 }, { current: rows, previous: [] }, now)
  assert.ok(strong.probs.home > 0.75, JSON.stringify(strong.probs))
  const close = footballModel({ home: 'B', away: 'C', kickoff: now + 3600 }, { current: rows, previous: [] }, now)
  assert.ok(Math.abs(close.probs.home - close.probs.away) < 0.3)
  for (const p of [strong.probs, close.probs]) assert.ok(Math.abs(sum(p) - 1) < 1e-9)
  const fit = fitPoisson(rows, now, null)
  assert.ok(fit.att.A > fit.att.D && fit.def.A < fit.def.D)
})

test('match estimate has bps summing to 10000 and readable signals', () => {
  const { rows, now } = league()
  const e = matchEstimate({ short: 'X', name: 'Test League', sport: 'soccer', slug: 'x' }, { home: 'A', away: 'D', kickoff: now + 3600 }, { current: rows, previous: [] }, null, now)
  assert.equal(sum(e.bps), 10_000)
  assert.equal(e.method, 'football-elo-poisson')
  assert.ok(e.signals.find((s) => s.label === 'Bookmaker consensus').value.startsWith('Not used'))
})

test('price model: at the money ≈ 50%, far strikes are unlikely', () => {
  assert.ok(Math.abs(probAbove(100, 100, 0.6, 7 / 365) - 0.5) < 0.02)
  assert.ok(probAbove(100, 150, 0.6, 7 / 365) < 0.01)
  assert.ok(probAbove(100, 70, 0.6, 7 / 365) > 0.99)
  const vol = annualVol([100, 101, 99, 102, 100, 103, 101])
  assert.ok(vol > 0.2 && vol < 1)
  const e = priceEstimate({ asset: 'BTC', strike: 110, closeTime: 30 * 86400, spot: 100, vol: 0.5, spotSource: 'x', volSource: 'y' }, 0)
  assert.equal(sum(e.bps), 10_000)
  assert.ok(e.outcomes.yes < 0.5)
})

test('estimate survives a round trip through rules text', () => {
  const e = priceEstimate({ asset: 'ETH', strike: 3000, closeTime: 86400 * 10, spot: 3100, vol: 0.6, spotSource: 'x', volSource: 'y' }, 0)
  const rules = embedEstimate('Resolves YES if…', e, 'yes')
  const back = extractEstimate(rules)
  assert.equal(back.rules, 'Resolves YES if…')
  assert.equal(back.estimate.m, 'price-lognormal')
  assert.equal(back.estimate.o, 'yes')
  assert.ok(back.estimate.s === 3100 && back.estimate.v === 0.6)
  assert.ok(rules.length < 400)
  const long = embedEstimate('x'.repeat(1190), e, 'yes')
  assert.equal(long, 'x'.repeat(1190))
  assert.equal(extractEstimate('plain').estimate, null)
})
