import { expect, it } from 'vitest'
import type { Match } from '../bets'
import { rowOf, sharesOn, type Held } from '../held'
import { clockTime, linesOf } from '../heldWords'
import { bet, matches, NOW } from './real'

const U = 10_000_000n
const villa = matches.find((m) => m.home.short === 'Aston Villa' && m.away.short === 'Leeds')!
const lakers = matches.find((m) => m.home.short === 'Lakers' && m.away.short === '76ers')!
const none = { yes: 0n, no: 0n, cost_yes: 0n, cost_no: 0n, spent: 0n, received: 0n, paid: false }
const ten = { yes: 10n * U, cost_yes: 4n * U, spent: 4n * U }
const held = (holding: Partial<Held['holding']>, over: Partial<Held> = {}): Held => ({
  id: 1n, question: 'Aston Villa to beat Leeds', match: villa.id, pick: 'home', status: 'open', calledAt: null, hold: 600n, holding: { ...none, ...holding }, ...over,
})
const say = (h: Held, m: Match | null | undefined = villa, now = NOW) => linesOf(rowOf(h, m, now, now), now, 'UTC')
const called = BigInt(NOW / 1000)

it('tells what a running bet is worth, and what it pays', () => {
  expect(say(held(ten))).toEqual([{ yes: true, title: 'Aston Villa to beat Leeds', main: 'Worth 3.82 tUSD', change: -1_780_000n, sub: '10.00 shares. Pays 10.00 tUSD if right.', sell: true,
    now: { shares: 10n * U, price: villa.bets.find((b) => b.pick === 'home')!.price!.yes.sell, cost: 4n * U, worth: 38_220_000n } }])
})
it('tells both sides apart when somebody has both', () => {
  const both = say(held({ ...ten, no: U, cost_no: U / 2n }))
  expect(both.map((l) => [l.yes, l.title, l.main, l.change])).toEqual([
    [true, 'Aston Villa to beat Leeds', 'Worth 3.82 tUSD', -1_780_000n], [false, 'No: Aston Villa to beat Leeds', 'Worth 0.58 tUSD', 880_000n],
  ])
  expect(both[1].sub).toBe('1.00 share. Pays 1.00 tUSD if right.')
})
it('names the other basketball team instead of "No"', () => {
  const [line] = say(held({ no: 5n * U }, { match: lakers.id, question: 'Lakers to beat 76ers' }), lakers)
  expect(line.title).toBe('76ers to beat Lakers')
})
it.each([
  ['closed for the match', { state: 'in' as const }, {}, 'Closed until the result.'],
  ['paused', {}, { status: 'paused' as const }, 'Paused for a moment.'],
  ['without a price', {}, { price: null }, 'No price to sell at right now.'],
])('offers no sale while a bet is %s, and says why', (_n, m, over, why) => {
  const [line] = say(held(ten), { ...villa, ...m, bets: [bet('home', 'x', over)] })
  expect(line).toMatchObject({ sell: false, main: '10.00 shares', change: null, sub: `Pays 10.00 tUSD if right. ${why}` })
})
it('never says a bet is worth nothing because it could not be read', () => {
  const [line] = linesOf(rowOf(held(ten), undefined, 0, NOW), NOW, 'UTC')
  expect(line).toMatchObject({ main: '10.00 shares', change: null, sell: false, sub: "Pays 10.00 tUSD if right. Prices can't be read right now." })
})
it('waits for the result, or for the money of a match that was called off', () => {
  expect(say(held(ten), { ...villa, state: 'post', finished: true })[0]).toMatchObject({ main: 'Checking the result', sell: false })
  expect(say(held(ten), { ...villa, state: 'post', finished: false })[0]).toMatchObject({ main: '4.00 tUSD goes back', sub: 'This match was called off. The money goes back by itself.' })
  expect(say(held(ten), null)[0]).toMatchObject({ main: 'Checking the result' })
})
it('says when a called result is paid', () => {
  expect(say(held(ten, { status: 'Yes', calledAt: called }))[0]).toMatchObject({ main: 'Won 10.00 tUSD', sub: 'Decided: Yes. Paid by itself after 9:10 AM.', change: null })
  expect(say(held(ten, { status: 'No', calledAt: called }))[0]).toMatchObject({ main: 'Lost', sub: 'Decided: No. A correction is possible until 9:10 AM.' })
  expect(say(held(ten, { status: 'Void', calledAt: called }))[0]).toMatchObject({ main: '4.00 tUSD goes back', sub: 'Called off. Paid by itself after 9:10 AM.' })
})
it('tells how a finished bet ended, with the profit', () => {
  expect(say(held({ ...ten, received: 10n * U, paid: true }, { status: 'Yes' }))[0]).toMatchObject({ main: 'Won 10.00 tUSD', change: 6n * U, sub: 'Decided: Yes. Paid.' })
  expect(say(held({ ...ten, paid: true }, { status: 'No' }))[0]).toMatchObject({ main: 'Lost', change: -4n * U })
  expect(say(held({ ...ten, received: 4n * U, paid: true }, { status: 'Void' }))[0]).toMatchObject({ main: '4.00 tUSD came back', change: 0n })
  expect(say(held({ spent: 4n * U, received: 5n * U }))[0]).toMatchObject({ main: 'Sold for 5.00 tUSD', sub: 'You put in 4.00 tUSD.', change: U })
})
it('gives a time its day when that is not today', () => {
  const at = Date.parse('2026-12-26T01:19:00Z') / 1000
  expect(clockTime(at, Date.parse('2026-12-26T09:00:00Z'), 'UTC')).toBe('1:19 AM')
  expect(clockTime(at, Date.parse('2026-12-25T23:00:00Z'), 'UTC')).toBe('Dec 26, 1:19 AM')
  expect(clockTime(at, Date.parse('2026-12-25T23:30:00Z'), 'Africa/Lagos')).toBe('2:19 AM')
})
it('knows the shares on one bet, and none once it is paid', () => {
  const list = [held(ten), held({ ...ten, no: 3n }, { pick: 'draw' }), held({ ...ten, paid: true }, { pick: 'away' })]
  // The number comes along: without it, a bet that was just opened could not be sold.
  expect(sharesOn(list, villa.id, 'draw')).toEqual({ yes: 10n * U, no: 3n, id: list[1].id })
  expect(typeof list[1].id).toBe('bigint')
  expect(sharesOn(list, villa.id, 'away')).toEqual({ yes: 0n, no: 0n })
  expect(sharesOn(list, 'EPL:1', 'home')).toEqual({ yes: 0n, no: 0n })
  expect(sharesOn(null, villa.id, 'home')).toEqual({ yes: 0n, no: 0n })
})
it('names the team that won a basketball game, not "No"', () => {
  const game = { match: lakers.id, question: 'Lakers to beat 76ers', paid: true }
  const over = { ...lakers, state: 'post' as const, finished: true }
  expect(say(held({ ...ten, paid: true }, { ...game, status: 'No' }), over)[0]).toMatchObject({ title: 'Lakers to beat 76ers', main: 'Lost', sub: '76ers won.' })
  expect(say(held({ no: 5n * U, spent: 2n * U, received: 5n * U, paid: true }, { ...game, status: 'No' }), over)[0]).toMatchObject({ title: '76ers to beat Lakers', main: 'Won 5.00 tUSD', sub: '76ers won. Paid.' })
})
