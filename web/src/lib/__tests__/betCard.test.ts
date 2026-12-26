import { describe, expect, it } from 'vitest'
import { accountOnly, dealOf, moved, priceShort, priceText, readAmount, sideNames, waitingText, whyNot } from '../betCard'
import { MAX_BET } from '../liveRules'
import { moneyFor, sharesFor, type BetState } from '../bets'
import { tusdDown, UNIT } from '../format'
import { bet, matches } from './real'

const epl = matches.find((m) => m.league === 'EPL')!, nba = matches.find((m) => m.league === 'NBA')!
const why = (text: string, buy = true, have: bigint | null = 1000n * UNIT) => { const r = readAmount(text, buy, have); return r.ok ? 'ok' : r.why }

describe('the amount somebody types', () => {
  it('reads plain numbers exactly', () => {
    for (const [text, units] of [['25', 25n * UNIT], ['0.01', UNIT / 100n], ['.5', UNIT / 2n], ['12.', 12n * UNIT], [' 7.25 ', 72_500_000n], ['1.23456789', 12_345_678n]] as const) {
      expect(readAmount(text, true, null)).toEqual({ ok: true, units })
    }
  })
  it('says nothing about an empty box, and allows nothing', () => expect(readAmount('  ', true, null)).toEqual({ ok: false, why: null }))
  it('refuses anything that could be read two ways', () => {
    for (const text of ['1,000', '10,5', '1.2.3', 'abc', '-5', '1e3', '.', '٢٥', '5 5', '0x10']) expect(why(text)).toBe('Use numbers only, like 25 or 12.50.')
  })
  it('keeps to the limits of a bet', () => {
    expect(why('100')).toBe('ok')
    expect(why('100.0000001')).toMatch(/most you can bet at once is 100 tUSD/)
    expect(why('0')).toMatch(/least you can bet/)
    expect(why('0.009')).toMatch(/least you can bet/)
    // Selling has no upper limit of its own.
    expect(readAmount('250', false, 300n * UNIT)).toEqual({ ok: true, units: 250n * UNIT })
  })
  it('refuses more than somebody has, to the last unit', () => {
    expect(readAmount('10', true, 10n * UNIT).ok).toBe(true)
    expect(readAmount('10', true, 10n * UNIT - 1n)).toEqual({ ok: false, short: true, why: 'You have 9.99 tUSD.' })
    expect(why('5', false, 4n * UNIT)).toBe('You have 4.00 shares to sell.')
  })
  it('does not block while the balance is unknown', () => expect(why('50', true, null)).toBe('ok'))
})

describe('what somebody gets', () => {
  it('uses the sums of the contract', () => {
    expect(dealOf(25n * UNIT, true, 5000n, false).get).toBe(sharesFor(25n * UNIT, 5000n))
    expect(dealOf(25n * UNIT, false, 5000n, false).get).toBe(moneyFor(25n * UNIT, 5000n))
  })
  it('names the worst case the server allows, wider during play', () => {
    expect(dealOf(10n * UNIT, true, 5000n, false).least).toBe(sharesFor(10n * UNIT, 5100n))
    expect(dealOf(10n * UNIT, true, 9000n, true).least).toBe(sharesFor(10n * UNIT, 9300n))
    expect(dealOf(10n * UNIT, false, 5000n, false).least).toBe(moneyFor(10n * UNIT, 4900n))
  })
  it('never promises less than nothing or more than shown', () => {
    for (let p = 100n; p <= 9900n; p += 100n) for (const buy of [true, false]) for (const live of [true, false]) {
      const d = dealOf(MAX_BET, buy, p, live)
      expect(d.least > 0n && d.least <= d.get).toBe(true)
    }
  })
})

describe('words', () => {
  it('shows prices exactly on the card and whole in lists', () => {
    expect([priceText(5133n), priceText(4600n), priceShort(5133n), priceShort(4650n)]).toEqual(['51.33¢', '46¢', '51¢', '47¢'])
  })
  it('rounds money down', () => {
    expect([tusdDown(199_999_999n), tusdDown(12_345_678_900_000n), tusdDown(0n), tusdDown(99_999n)]).toEqual(['19.99', '1,234,567.89', '0.00', '0.00'])
  })
  it('tells about a move of a cent or more, and whether it is worse', () => {
    expect(moved(4300n, 4400n, true)).toEqual({ text: 'The price moved from 43¢ to 44¢.', worse: true })
    expect(moved(4300n, 4400n, false)?.worse).toBe(false)
    expect(moved(4400n, 4300n, false)?.worse).toBe(true)
    expect(moved(4300n, 4399n, true)).toBeNull()
  })
  it('has a reason for every state but open', () => {
    const states: BetState[] = ['updating', 'paused', 'unpriced', 'unreadable', 'closed', 'closing', 'waiting', 'off', 'Yes', 'No', 'Void']
    expect(whyNot('open', epl)).toBeNull()
    for (const s of states) expect(whyNot(s, epl)).toMatch(/\.$/)
    expect(whyNot('unreadable', epl)).not.toMatch(/no real price/)
  })
  it('names the teams on a basketball winner bet only', () => {
    expect(sideNames(nba, bet('home', ''))).toEqual([nba.home.short, nba.away.short])
    expect(sideNames(nba, bet('points-200.5', ''))).toEqual(['Yes', 'No'])
    expect(sideNames(epl, bet('home', ''))).toEqual(['Yes', 'No'])
  })
  it('asks for our own account from kick-off by the clock', () => {
    expect(accountOnly(epl, bet('home', ''), epl.kickoff * 1000 - 1)).toBe(false)
    expect(accountOnly(epl, bet('home', ''), epl.kickoff * 1000)).toBe(true)
  })
  it('changes its words when a bet takes long', () => {
    expect(waitingText(5, true)).toMatch(/5 to 40 seconds/)
    expect(waitingText(41, true)).toMatch(/don't place it again/)
  })
})
