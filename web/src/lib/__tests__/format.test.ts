import { describe, expect, it } from 'vitest'
import { cents, shortAddr, timeLeft, toUnits, tusd, tusdSigned } from '../format'

describe('format', () => {
  it('parses tUSD amounts into 7-decimal units', () => {
    expect(toUnits('25')).toBe(250_000_000n)
    expect(toUnits('0.5')).toBe(5_000_000n)
    expect(toUnits('1.23456789')).toBe(12_345_678n) // extra digits are cut, not rounded up
    expect(toUnits('')).toBe(0n)
  })
  it('formats units and basis points', () => {
    expect(tusd(12_345_678_900n)).toBe('1,234.57')
    expect(cents(5466)).toBe(55)
  })
  it('shortens an address', () => {
    expect(shortAddr('GCJIPCKZFNMDRNTIFDSIG47HMJGZIVR4NEWIBVOVWKVKGBHEC3I4BZ4T')).toBe('GCJI-BZ4T')
  })
  it('describes time left', () => {
    const now = Date.UTC(2026, 11, 16, 12, 0)
    expect(timeLeft(now / 1000 - 1, now)).toBe('Closed')
    expect(timeLeft(now / 1000 + 90 * 60, now)).toBe('1h 30m left')
    expect(timeLeft(now / 1000 + 2 * 86400 + 3600, now)).toBe('2d 1h left')
  })
})

it('shows a change that agrees with the two amounts around it', () => {
  // 5.00 in and 4.3538 back, shown as 4.35.
  expect(tusdSigned(-6_461_867n)).toBe('−0.65')
  expect(tusdSigned(-80_000_000n)).toBe('−8.00')
  expect(tusdSigned(6_399_999n)).toBe('+0.63')
  expect(tusdSigned(0n)).toBe('+0.00')
})
