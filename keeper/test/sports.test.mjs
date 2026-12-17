import { test } from 'node:test'
import assert from 'node:assert/strict'
import { marketsFor, matchGroup, norm, outcomeOf, parseGroup, previousSlug, resultFor } from '../sports.mjs'

const epl = { slug: 'epl-2026', name: 'Premier League', short: 'EPL', sport: 'soccer' }
const nba = { slug: 'nba-2026', name: 'NBA', short: 'NBA', sport: 'basketball' }
const f = { home: 'Arsenal', away: 'Man Utd', kickoff: Date.UTC(2026, 11, 20, 16, 30) / 1000, homeScore: null, awayScore: null }

test('football match opens home, draw and away markets sharing one group', () => {
  const ms = marketsFor(epl, f, () => 'crest.png', { home: 5200, draw: 2500, away: 2300 })
  assert.equal(ms.length, 3)
  assert.deepEqual(ms.map((m) => m.outcome), ['home', 'draw', 'away'])
  assert.ok(ms.every((m) => m.group === 'EPL|2026-12-20|Arsenal|Man Utd'))
  assert.equal(ms.reduce((s, m) => s + m.yes_bps, 0), 10000)
  assert.ok(ms.every((m) => m.close === f.kickoff && m.rules.length < 1200 && m.question.length < 200))
})

test('basketball game opens one home market', () => {
  const ms = marketsFor(nba, { ...f, home: 'Boston Celtics', away: 'Washington Wizards' }, () => '', { home: 8000, away: 2000 })
  assert.equal(ms.length, 1)
  assert.equal(ms[0].question, 'Will the Boston Celtics beat the Washington Wizards?')
  assert.equal(ms[0].yes_bps, 8000)
})

test('results map to each outcome market', () => {
  const home = { ...f, homeScore: 2, awayScore: 1 }
  const draw = { ...f, homeScore: 1, awayScore: 1 }
  const away = { ...f, homeScore: 0, awayScore: 3 }
  assert.deepEqual(['home', 'draw', 'away'].map((o) => resultFor(o, home)), ['Yes', 'No', 'No'])
  assert.deepEqual(['home', 'draw', 'away'].map((o) => resultFor(o, draw)), ['No', 'Yes', 'No'])
  assert.deepEqual(['home', 'draw', 'away'].map((o) => resultFor(o, away)), ['No', 'No', 'Yes'])
  assert.equal(resultFor('home', f), null)
})

test('group keys round-trip', () => {
  assert.deepEqual(parseGroup(matchGroup(epl, f)), { short: 'EPL', day: '2026-12-20', home: 'Arsenal', away: 'Man Utd' })
})

test('team names normalize across sources', () => {
  assert.equal(norm('Man Utd'), norm('Manchester United'))
  assert.equal(norm('Atlético de Madrid'), norm('Atletico Madrid'))
  assert.equal(norm('1. FC Köln'), 'cologne')
})

test('ladder strikes are readable and distinct', async () => {
  const { roundStrike } = await import('../strikes.mjs')
  const eth = [-0.15, -0.05, 0.05, 0.15].map((s) => roundStrike(1372 * (1 + s)))
  assert.deepEqual(eth, [1150, 1300, 1450, 1600])
  assert.equal(new Set(eth).size, 4)
  assert.equal(roundStrike(0.1146 * 1.1), 0.125)
})

test('questions read naturally and map back to outcomes (new and old wording)', () => {
  const ms = marketsFor(epl, f, () => '', { home: 5200, draw: 2500, away: 2300 })
  assert.deepEqual(ms.map((m) => m.question), ['Will Arsenal beat Man Utd?', 'Will Arsenal vs Man Utd end in a draw?', 'Will Man Utd beat Arsenal?'])
  for (const m of ms) assert.equal(outcomeOf(m.question, m.group), m.outcome)
  const g = matchGroup(epl, f)
  assert.equal(outcomeOf('Arsenal win vs Man Utd?', g), 'home')
  assert.equal(outcomeOf('Man Utd win at Arsenal?', g), 'away')
  assert.equal(outcomeOf('Arsenal vs Man Utd ends in a draw?', g), 'draw')
  assert.equal(outcomeOf('Boston Celtics beat the Washington Wizards?', ''), 'home')
})

test('previous season slug', () => {
  assert.equal(previousSlug('epl-2026'), 'epl-2025')
  assert.equal(previousSlug('la-liga-2026'), 'la-liga-2025')
})
