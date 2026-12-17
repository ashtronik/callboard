// Price-threshold markets ("BTC above $X on <date>"): probability that the
// price at close is above the strike, from a lognormal model with zero drift
// and volatility measured from the last 90 daily closes. This is the same
// assumption options pricing uses; it says nothing about direction.

const COINGECKO_ID = { BTC: 'bitcoin', ETH: 'ethereum', XLM: 'stellar', USDC: 'usd-coin' }
const KRAKEN_PAIR = { BTC: 'XBTUSD', ETH: 'ETHUSD', XLM: 'XLMUSD', USDC: 'USDCUSD' }

/** Daily closes (oldest first) and the source used. */
export async function dailyCloses(asset, fetchImpl = fetch) {
  const id = COINGECKO_ID[asset]
  try {
    const r = await fetchImpl(`https://api.coingecko.com/api/v3/coins/${id}/market_chart?vs_currency=usd&days=90&interval=daily`)
    if (r.ok) {
      const d = await r.json()
      if (d.prices?.length > 30) return { closes: d.prices.map((x) => x[1]), source: 'CoinGecko daily closes (90 days)' }
    }
  } catch { /* fall through */ }
  const r = await fetchImpl(`https://api.kraken.com/0/public/OHLC?pair=${KRAKEN_PAIR[asset]}&interval=1440`)
  const d = await r.json()
  const rows = Object.values(d.result ?? {}).find(Array.isArray) ?? []
  if (rows.length < 30) throw new Error(`no price history for ${asset}`)
  return { closes: rows.slice(-91).map((x) => Number(x[4])), source: 'Kraken daily closes (90 days)' }
}

/** Latest USD price from CoinGecko (used by the web API; the keeper uses Reflector). */
export async function spotPrice(asset, fetchImpl = fetch) {
  const id = COINGECKO_ID[asset]
  const r = await fetchImpl(`https://api.coingecko.com/api/v3/simple/price?ids=${id}&vs_currencies=usd`)
  if (!r.ok) throw new Error(`coingecko price ${asset} → ${r.status}`)
  const v = (await r.json())[id]?.usd
  if (!(v > 0)) throw new Error(`no price for ${asset}`)
  return v
}

/** Annualized volatility of daily log returns (crypto trades every day). */
export function annualVol(closes) {
  const r = []
  for (let i = 1; i < closes.length; i++) r.push(Math.log(closes[i] / closes[i - 1]))
  const mean = r.reduce((a, x) => a + x, 0) / r.length
  const v = r.reduce((a, x) => a + (x - mean) ** 2, 0) / (r.length - 1)
  return Math.sqrt(v * 365)
}

function normCdf(x) {
  // Abramowitz–Stegun 7.1.26
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2)
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2)
  return x >= 0 ? (1 + y) / 2 : (1 - y) / 2
}

/** P(price at close > strike). */
export function probAbove(spot, strike, vol, years) {
  if (years <= 0) return spot > strike ? 1 : 0
  const sd = vol * Math.sqrt(years)
  const d2 = (Math.log(spot / strike) - (sd * sd) / 2) / sd
  return normCdf(d2)
}

/** Distance to the strike in standard deviations (for the explanation). */
export function sigmas(spot, strike, vol, years) {
  return Math.log(strike / spot) / (vol * Math.sqrt(Math.max(years, 1e-6)))
}
