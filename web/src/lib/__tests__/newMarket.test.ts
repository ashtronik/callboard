import { describe, expect, it } from 'vitest'
import { amountTyped, faultsOf, marketArgs, type Draft } from '../newMarket'
import { sourceLink } from '../format'

const NOW = Date.parse('2026-12-26T08:00:00Z')
const at = (sec: number) => new Date(NOW + sec * 1000).toISOString()
const draft = (part: Partial<Draft> = {}): Draft => ({
  question: 'Will Arsenal beat Chelsea?', category: 'Sports', close: at(86_400), type: 'event',
  rules: 'Yes if Arsenal win in regular time.', source: '', feed: 'BTC', strike: '', above: true, seed: '200', odds: 60, ...part,
})
const fields = (part: Partial<Draft>, balance: bigint | null = null) => faultsOf(draft(part), balance, NOW).map((f) => f.at)

describe('faultsOf', () => {
  it('finds nothing wrong with a full draft', () => expect(fields({})).toEqual([]))
  it('wants a full question the contract can hold, counted in bytes', () => {
    expect(fields({ question: '  Will?  ' })).toEqual(['question'])
    expect(fields({ question: 'a'.repeat(200) })).toEqual([])
    expect(fields({ question: `${'a'.repeat(199)}é` })).toEqual(['question'])
  })
  it('wants a close time from ten minutes to one year away', () => {
    expect(fields({ close: '' })).toEqual(['close'])
    expect(fields({ close: at(599) })).toEqual(['close'])
    expect(fields({ close: at(600) })).toEqual([])
    expect(fields({ close: at(366 * 86_400 + 60) })).toEqual(['close'])
  })
  it('wants rules for a community market and fills them in for a price', () => {
    expect(fields({ rules: ' too short ' })).toEqual(['rules'])
    expect(fields({ rules: '’'.repeat(401) })).toEqual(['rules'])
    expect(fields({ type: 'price', rules: '', strike: '0.12' })).toEqual([])
  })
  it('wants a price above zero that is not absurd', () => {
    for (const strike of ['', '0', '.', '0.0000001', '9999999999']) expect(fields({ type: 'price', strike })).toEqual(['strike'])
  })
  it('wants a seed that is large enough and that they have', () => {
    for (const seed of ['', '.', '99.99', '500.1.2']) expect(fields({ seed })).toEqual(['seed'])
    expect(fields({ seed: '100' }, 1_000_000_000n)).toEqual([])
    const [f] = faultsOf(draft({ seed: '100.01' }), 1_000_000_000n, NOW)
    expect(f).toEqual({ at: 'seed', text: 'You have 100.00 tUSD, less than this seed.', short: true })
  })
  it('lists faults in the order of the form', () => {
    expect(fields({ question: '', close: '', rules: '', source: 'x'.repeat(301), seed: '' })).toEqual(['question', 'close', 'rules', 'source', 'seed'])
  })
})

describe('marketArgs', () => {
  it('sends what was typed', () => {
    expect(marketArgs(draft({ question: ' Will Arsenal beat Chelsea? ', seed: '150.5' }))).toEqual({
      question: 'Will Arsenal beat Chelsea?', category: 'Sports', rules: 'Yes if Arsenal win in regular time.', source: '',
      close_time: BigInt(NOW / 1000 + 86_400), kind: { tag: 'Event', values: undefined }, seed: 1_505_000_000n, yes_bps: 6000n,
    })
  })
  it('gives a price 14 decimals and writes its rules', () => {
    const a = marketArgs(draft({ type: 'price', feed: 'XLM', strike: '0.1251', above: false, rules: '' }))
    expect(a.kind).toEqual({ tag: 'Price', values: [{ asset: 'XLM', strike: 12_510_000_000_000n, above: false }] })
    expect(a.rules).toContain('XLM/USD price at the close time is below $0.1251,')
  })
})

it('amountTyped keeps digits and one dot', () => {
  expect(['100,000', '1.2.3', 'a12b', '.5', '7.'].map(amountTyped)).toEqual(['100000', '1.23', '12', '.5', '7.'])
})

it('sourceLink only links web addresses', () => {
  expect(sourceLink('premierleague.com/fixtures')).toBe('https://premierleague.com/fixtures')
  expect(sourceLink(' https://espn.com ')).toBe('https://espn.com')
  for (const s of ['', 'the BBC', 'javascript:alert(1)', 'data:text/html,x', 'http://', 'BBC']) expect(sourceLink(s)).toBeNull()
})
