import { describe, expect, it } from 'vitest'
import { brightness, calm, contrast, kitOf, surname } from '../shirt'

describe('team shirts', () => {
  it('calms raw screen colours and leaves quiet ones alone', () => {
    expect(calm('#0000ff')).toBe('#1852b8')
    expect(calm('#ffffff')).toBe('#ffffff')
    expect(calm('#e20520')).not.toBe('#e20520')
  })

  it('never draws a black block', () => {
    expect(kitOf('NBA', { id: '17', color: '#000000' }).body).toBe('#4a5a60')
  })

  it('draws a plain shirt when the source has no usable colour', () => {
    for (const color of ['', 'red', '#12']) expect(kitOf('EPL', { id: '9', color }).body).toBe('#c9d6ea')
  })

  it('keeps the lettering readable on any colour', () => {
    for (let r = 0; r <= 255; r += 51) for (let g = 0; g <= 255; g += 51) for (let b = 0; b <= 255; b += 51) {
      const color = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`
      const { body, print } = kitOf('EPL', { id: '0', color })
      expect(contrast(body, print), color).toBeGreaterThanOrEqual(3)
      expect(brightness(body), color).toBeGreaterThanOrEqual(0.012)
    }
  })

  it('knows a shirt by league and team, because two leagues share numbers', () => {
    expect(kitOf('EPL', { id: '362', color: '#660e36' }).sleeve).toBe('#8cc8ec')
    expect(kitOf('NBA', { id: '362', color: '#660e36' }).sleeve).not.toBe('#8cc8ec')
  })

  it('puts the family name on the back', () => {
    expect(surname('Bukayo Saka')).toBe('SAKA')
    expect(surname('Tim Hardaway Jr.')).toBe('HARDAWAY')
    expect(surname('Shai Gilgeous-Alexander')).toBe('GILGEOUS-ALEXANDER')
    expect(surname(' Alisson ')).toBe('ALISSON')
  })
})
