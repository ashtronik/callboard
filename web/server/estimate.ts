// Callboard estimate for one market, for its detail page.
//
// - opening: the snapshot the keeper wrote into the market's rules on chain
//   when it opened the market (null for markets opened before estimates
//   existed, or by users).
// - current: the explanation now: the match model, the price model, or the
//   researched evidence for curated markets. For closed matches the model is
//   computed as of kick-off, so the result can never leak into it.
// The estimate never sets or changes the market price; trading does.
import type { Market } from '../src/contracts/callboard.js'
import curated from '../../markets/curated.json' with { type: 'json' }
import {
  LEAGUES, annualVol, dailyCloses, extractEstimate, leagueData, matchEstimate, outcomeOf, parseGroup, priceEstimate, spotPrice,
  type Estimate, type OpeningSnapshot, type ResultRow,
} from '../../estimate/index.mjs'

export interface CurrentEstimate {
  method: string
  /** Probability of this market's YES, 0..1. */
  probability: number
  asOf: number
  outcomes: Record<string, number>
  signals: { label: string; value: string }[]
  sources: { name: string; url: string }[]
  note?: string
}

export interface EstimateResponse {
  /** Which outcome of its group this market is (home / draw / away), or yes. */
  outcome: string
  /** Names for the outcome keys, e.g. { home: 'Arsenal', draw: 'Draw', away: 'Man Utd' }. */
  labels: Record<string, string>
  opening: OpeningSnapshot | null
  current: CurrentEstimate | null
  /** Why there is no current estimate, in plain words. */
  reason?: string
}

interface CuratedEntry {
  question: string
  evidence?: { estimate: number; checked: string; signals: { label: string; value: string }[]; sources: { name: string; url: string }[] }
}

const TTL = 30 * 60 * 1000
const cache = new Map<string, { at: number; value: Promise<unknown> }>()
function memo<T>(key: string, f: () => Promise<T>): Promise<T> {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL) return hit.value as Promise<T>
  const value = f()
  cache.set(key, { at: Date.now(), value })
  value.catch(() => cache.delete(key))
  return value
}

const now = () => Math.floor(Date.now() / 1000)

function toCurrent(e: Estimate, key: string): CurrentEstimate {
  return { method: e.method, probability: e.outcomes[key], asOf: e.asOf, outcomes: e.outcomes, signals: e.signals, sources: e.sources, note: e.note }
}

export async function estimateFor(m: Market): Promise<EstimateResponse> {
  const { estimate: opening } = extractEstimate(m.rules ?? '')

  // Curated markets: researched evidence, dated.
  const entry = (curated as CuratedEntry[]).find((c) => c.question === m.question)
  if (entry) {
    const ev = entry.evidence
    if (!ev) return { outcome: 'yes', labels: { yes: 'Yes', no: 'No' }, opening, current: null, reason: 'No structured evidence was recorded for this market. Its opening price was set by Callboard when it was created.' }
    return {
      outcome: 'yes', labels: { yes: 'Yes', no: 'No' }, opening,
      current: {
        method: 'curated-evidence', probability: ev.estimate, asOf: Math.floor(Date.parse(ev.checked) / 1000),
        outcomes: { yes: ev.estimate, no: 1 - ev.estimate }, signals: ev.signals, sources: ev.sources,
        note: `Evidence checked ${ev.checked}. The estimate weighs these signals by judgment; it is not a statistical model.`,
      },
    }
  }

  // Match markets.
  if (m.group) {
    const g = parseGroup(m.group)
    const league = LEAGUES.find((l) => l.short === g.short)
    const outcome = outcomeOf(m.question, m.group)
    const labels: Record<string, string> = league?.sport === 'basketball' ? { home: g.home, away: g.away } : { home: g.home, draw: 'Draw', away: g.away }
    if (!league) return { outcome, labels, opening, current: null, reason: 'Unknown league.' }
    const data = await memo(`league:${league.slug}`, () => leagueData(league)) as { current: ResultRow[]; previous: ResultRow[] }
    const kickoff = Number(m.close_time)
    const est = matchEstimate(league, { home: g.home, away: g.away, kickoff }, data, null, Math.min(now(), kickoff))
    if (!est) return { outcome, labels, opening, current: null, reason: 'Not enough past results to estimate this match.' }
    return { outcome, labels, opening, current: toCurrent(est, outcome) }
  }

  // Price-threshold markets.
  if (m.kind.tag === 'Price') {
    const spec = m.kind.values[0]
    const labels = { yes: 'Yes', no: 'No' }
    if (Number(m.close_time) <= now()) return { outcome: 'yes', labels, opening, current: null, reason: 'This market has closed; it settles from the oracle price.' }
    const asset = spec.asset
    const [hist, spot] = await Promise.all([
      memo(`vol:${asset}`, () => dailyCloses(asset)),
      memo(`spot:${asset}`, () => spotPrice(asset)),
    ])
    const est = priceEstimate({
      asset, strike: Number(spec.strike) / 1e14, above: spec.above, closeTime: Number(m.close_time),
      spot, vol: annualVol(hist.closes), spotSource: 'CoinGecko', volSource: hist.source,
    })
    return { outcome: 'yes', labels, opening, current: toCurrent(est, 'yes') }
  }

  // User-created markets: the creator chose the opening price.
  return {
    outcome: 'yes', labels: { yes: 'Yes', no: 'No' }, opening, current: null,
    reason: 'This market was created by a user, who set its opening price. Callboard has no model for it; the price comes from trading.',
  }
}
