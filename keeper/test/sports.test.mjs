import { test } from 'node:test'
import assert from 'node:assert/strict'
import { marketsFor, matchGroup, norm, parseGroup, resultFor } from '../sports.mjs'

const epl = { slug: 'epl-2026', name: 'Premier League', short: 'EPL', sport: 'soccer' }
const nba = { slug: 'nba-2026', name: 'NBA', short: 'NBA', sport: 'basketball' }
const f = { home: 'Arsenal', away: 'Man Utd', kickoff: Date.UTC(2026, 11, 20, 16, 30) / 1000, homeScore: null, awayScore: null }

test('football match opens home, draw and away markets sharing one group', () => {
  const ms = marketsFor(epl, f, () => 'crest.png')
  assert.equal(ms.length, 3)
  assert.deepEqual(ms.map((m) => m.outcome), ['home', 'draw', 'away'])
  assert.ok(ms.every((m) => m.group === 'EPL|2026-12-20|Arsenal|Man Utd'))
  assert.equal(ms.reduce((s, m) => s + m.yes_bps, 0), 10000)
  assert.ok(ms.every((m) => m.close === f.kickoff && m.rules.length < 1200 && m.question.length < 200))
})

test('basketball game opens one home market', () => {
  const ms = marketsFor(nba, { ...f, home: 'Boston Celtics', away: 'Washington Wizards' }, () => '')
  assert.equal(ms.length, 1)
  assert.equal(ms[0].question, 'Boston Celtics beat the Washington Wizards?')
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
