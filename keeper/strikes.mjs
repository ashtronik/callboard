/** Rounds a price to a readable strike: steps of 1/20 of its order of magnitude. */
export function roundStrike(usd) {
  const mag = 10 ** Math.floor(Math.log10(usd))
  const step = mag / 20
  // Round in integer steps, then trim float noise (e.g. 0.11500000000000001).
  return Number((Math.round(usd / step) * step).toPrecision(6))
}

const at20 = (y, m, d) => Date.UTC(y, m - 1, d, 20) / 1000

/** Several strikes for one closing time, so the board shows a spread of chances. Steps are distances from the price on the day they open. */
export const LADDERS = [
  { close: at20(2026, 12, 31), day: 'Dec 31', year: 2026, steps: { BTC: [-0.15, -0.05, 0.05, 0.15], ETH: [-0.15, -0.05, 0.05, 0.15], XLM: [-0.2, -0.1, 0.1, 0.2] } },
  { close: at20(2027, 1, 15), day: 'Jan 15', year: 2027, steps: { BTC: [-0.05, 0.05], ETH: [-0.05, 0.05], XLM: [-0.1, 0.1] } },
  { close: at20(2027, 1, 31), day: 'Jan 31', year: 2027, steps: { BTC: [-0.15, -0.05, 0.05, 0.15], ETH: [-0.15, -0.05, 0.05, 0.15], XLM: [-0.2, -0.1, 0.1, 0.2] } },
]

const isPrice = (m, feed) => m.kind.tag === 'Price' && m.kind.values[0].asset === feed

/**
 * True when this keeper already opened this ladder. Strikes come from the price
 * on the day it opened, so later runs must not add a second set at a new price.
 * Somebody else's market for the same moment doesn't count.
 */
export const hasLadder = (markets, feed, close, mine) =>
  markets.some((m) => isPrice(m, feed) && Number(m.close_time) === close && m.creator === mine)

/** True when a coin has a market that closes within the next day and a half. A ladder weeks away is not a daily market. */
export const hasDaily = (markets, feed, now) => markets.some((m) => isPrice(m, feed) && m.resolution.tag === 'Pending' &&
  Number(m.close_time) > now + 3 * 3600 && Number(m.close_time) <= now + 36 * 3600)
