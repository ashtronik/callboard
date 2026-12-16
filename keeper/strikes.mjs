/** Rounds a price to a readable strike: steps of 1/20 of its order of magnitude. */
export function roundStrike(usd) {
  const mag = 10 ** Math.floor(Math.log10(usd))
  const step = mag / 20
  // Round in integer steps, then trim float noise (e.g. 0.11500000000000001).
  return Number((Math.round(usd / step) * step).toPrecision(6))
}
