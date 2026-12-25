// Turns probabilities into opening prices: basis points that sum to exactly 10,000.

/**
 * Probabilities → basis points. Each outcome stays within [min, max] (the
 * contract's AMM needs both sides of a pool; extreme prices also need extreme
 * evidence), and the parts sum to exactly 10,000 (largest-remainder rounding).
 */
export function toBps(probs, min = 300, max = 9500) {
  const keys = Object.keys(probs)
  const lo = min / 1e4, hi = max / 1e4
  const total = keys.reduce((a, k) => a + probs[k], 0)
  let p = keys.map((k) => probs[k] / total)
  // Pin parts outside the bounds, share what is left among the free parts in
  // proportion, repeat until no free part crosses a bound.
  const fixed = new Array(p.length).fill(null)
  for (let i = 0; i < p.length; i++) {
    const free = p.map((_, j) => j).filter((j) => fixed[j] === null)
    const room = 1 - fixed.reduce((a, x) => a + (x ?? 0), 0)
    const mass = free.reduce((a, j) => a + p[j], 0)
    for (const j of free) p[j] = mass > 0 ? (p[j] / mass) * room : room / free.length
    let changed = false
    for (const j of free) {
      if (p[j] > hi) { fixed[j] = hi; changed = true } else if (p[j] < lo) { fixed[j] = lo; changed = true }
    }
    if (!changed) break
    fixed.forEach((x, j) => { if (x !== null) p[j] = x })
  }
  // If every part got pinned, the capped part gives way so the floors hold.
  const over = p.reduce((a, x) => a + x, 0) - 1
  if (Math.abs(over) > 1e-12) { const j = p.indexOf(Math.max(...p)); p[j] -= over }
  p = p.map((x) => x * 1e4)
  const floor = p.map(Math.floor)
  let left = 10_000 - floor.reduce((a, x) => a + x, 0)
  const order = p.map((x, i) => [x - floor[i], i]).sort((a, b) => b[0] - a[0])
  for (const [, i] of order) { if (left <= 0) break; floor[i]++; left-- }
  const out = {}
  keys.forEach((k, i) => { out[k] = floor[i] })
  return out
}
