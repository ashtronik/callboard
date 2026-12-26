// tUSD has 7 decimals; prices from the contract are basis points.
export const UNIT = 10_000_000n

export function toUnits(tusd: string | number): bigint {
  const [whole, frac = ''] = String(tusd).trim().split('.')
  const f = (frac + '0000000').slice(0, 7)
  return BigInt(whole || '0') * UNIT + BigInt(f || '0')
}

export function tusd(units: bigint | number, digits = 2): string {
  const v = Number(units) / Number(UNIT)
  return v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

/** Two decimals, rounded down, so a page never promises more than there is. */
export function tusdDown(units: bigint): string {
  const cents = units / 100_000n
  return `${(cents / 100n).toLocaleString('en-US')}.${String(cents % 100n).padStart(2, '0')}`
}

/** "+1.25" or "−0.65". Rounded down like tusdDown, so 5.00 in and 4.35 back reads as −0.65. */
export function tusdSigned(units: bigint): string {
  return units < 0n ? `−${tusdDown(-units + 99_999n)}` : `+${tusdDown(units)}`
}

export function compact(units: bigint | number): string {
  const v = Number(units) / Number(UNIT)
  return v.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 })
}

/** Basis points (0..10000) to whole cents, e.g. 5466 -> 55. */
export function cents(bps: bigint | number): number {
  return Math.round(Number(bps) / 100)
}

/** The start and end of a long address: GCJI-BZ4T. */
export function shortAddr(a: string): string {
  return `${a.slice(0, 4)}-${a.slice(-4)}`
}

export function timeLeft(closeSec: bigint | number, nowMs = Date.now()): string {
  const s = Number(closeSec) - Math.floor(nowMs / 1000)
  if (s <= 0) return 'Closed'
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (d > 0) return `${d}d ${h}h left`
  if (h > 0) return `${h}h ${m}m left`
  return `${Math.max(m, 1)}m left`
}

export function dateTime(sec: bigint | number): string {
  return new Date(Number(sec) * 1000).toLocaleString('en-US', {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
  })
}

/**
 * Where a market's result can be checked, as typed by whoever opened it. Only
 * a web address becomes a link; "premierleague.com/fixtures" is one too.
 */
export function sourceLink(source: string): string | null {
  const s = source.trim()
  const full = /^https?:\/\//i.test(s) ? s : /^[a-z\d-]+(\.[a-z\d-]+)+([/?#]\S*)?$/i.test(s) ? `https://${s}` : ''
  return full && URL.canParse(full) ? full : null
}

/** Rules text without the opening-estimate snapshot the keeper appends on chain. */
export function humanRules(rules: string): string {
  const i = rules.indexOf('\n\n[callboard-estimate]')
  return i < 0 ? rules : rules.slice(0, i)
}
