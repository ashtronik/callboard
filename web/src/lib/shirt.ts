// The back of a team's shirt, for any team: the main colour comes from the
// score source, so new teams get their shirt without anybody typing it in.
import type { League, Team } from './bets'

export interface Kit { body: string; sleeve: string; print: string; trim: string }

const INK = '#14294f'
const WHITE = '#ffffff'
const PLAIN = '#c9d6ea'
/** Dark lettering and black shirts use these, so no shirt is a black block. */
const SLATE = '#4a5a60'

/** Shirts whose sleeves or lettering are known to differ from one plain colour. */
const KNOWN: Record<string, Partial<Kit>> = {
  'EPL:362': { body: '#7a1f3d', sleeve: '#8cc8ec' },
  'EPL:359': { sleeve: WHITE },
  'EPL:357': { print: '#1d428a' },
}

const parts = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
const toHex = (rgb: number[]) => `#${rgb.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`

/** How bright a colour looks, from 0 to 1, as the contrast rules count it. */
export function brightness(hex: string): number {
  const [r, g, b] = parts(hex).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const contrast = (a: string, b: string) => {
  const [x, y] = [brightness(a), brightness(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** Score sources use raw screen colours. Same colour, calmer strength. */
export function calm(hex: string): string {
  const [r, g, b] = parts(hex)
  const top = Math.max(r, g, b), low = Math.min(r, g, b), spread = top - low
  if (spread < 0.08) return hex
  const hue = 60 * (top === r ? ((g - b) / spread + 6) % 6 : top === g ? (b - r) / spread + 2 : (r - g) / spread + 4)
  const light = (top + low) / 2
  const warm = hue > 20 && hue < 70
  const strength = Math.min(spread / (1 - Math.abs(2 * light - 1)), warm ? 0.9 : 0.8)
  const level = warm ? Math.max(light, 0.62) : light > 0.6 ? light : Math.min(Math.max(light, 0.32), 0.48)
  const part = (n: number) => {
    const k = (n + hue / 30) % 12
    return level - strength * Math.min(level, 1 - level) * Math.max(-1, Math.min(k - 3, 9 - k, 1))
  }
  const out = [part(0), part(8), part(4)]
  // Pure screen blue becomes a cloth blue.
  const [, green, blue] = out
  if (blue === Math.max(...out) && blue >= 190 / 255 && (blue - Math.min(...out)) / blue >= 0.8) {
    out[1] = Math.max(green, 82 / 255)
    out[2] = Math.min(blue, 184 / 255)
  }
  return toHex(out)
}

export function kitOf(league: League, team: Pick<Team, 'id' | 'color'>): Kit {
  const known = KNOWN[`${league}:${team.id}`] ?? {}
  let body = known.body ?? (/^#[0-9a-f]{6}$/i.test(team.color) ? calm(team.color.toLowerCase()) : PLAIN)
  if (brightness(body) < 0.012) body = SLATE
  const print = known.print ?? (contrast(WHITE, body) >= 3 ? WHITE : INK)
  const sleeve = known.sleeve ?? body
  return { body, sleeve, print, trim: known.sleeve && known.sleeve !== WHITE ? known.sleeve : print }
}

/** What goes on the back: "SAKA", "GILGEOUS-ALEXANDER". */
export function surname(name: string): string {
  const words = name.trim().replace(/\s+(jr\.?|junior|sr\.?|ii|iii|iv)$/i, '').split(/\s+/)
  return words[words.length - 1].toUpperCase()
}
