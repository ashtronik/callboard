// Callboard estimate engine. One record format for every category:
//   { v, method, asOf, outcomes: { key: probability }, bps: { key: basis points },
//     signals: [{ label, value }], sources: [{ name, url }], note }
// The estimate opens a market (its opening price). After that, trading sets
// the price; estimates never overwrite it.
import { basketballModel, footballModel } from './football.mjs'
import { consensus } from './odds.mjs'
import { blend, toBps, bookWeight } from './combine.mjs'
import { probAbove, sigmas } from './price.mjs'

export { norm, sameTeam } from './teams.mjs'
export { fetchLeagueOdds, ODDS_SPORT } from './odds.mjs'
export { dailyCloses, annualVol, spotPrice } from './price.mjs'
export { LEAGUES, leagueData, previousSlug, parseGroup, outcomeOf } from './leagues.mjs'

const pct = (x) => `${Math.round(x * 100)}%`
const ord = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th')
const rec = ([w, d, l]) => `${w}W ${d}D ${l}L`
const per = (x, n) => (n ? (x / n).toFixed(1) : '–')

/**
 * Home / draw / away (football) or home / away (basketball) estimate.
 * @param league  { short, name, sport, slug }
 * @param match   { home, away, kickoff }
 * @param data    { current, previous } result rows
 * @param odds    league odds snapshot from fetchLeagueOdds, or null
 */
export function matchEstimate(league, match, data, odds, now = Math.floor(Date.now() / 1000)) {
  const isFootball = league.sport !== 'basketball'
  const model = isFootball ? footballModel(match, data, now) : basketballModel(match, data, now)
  if (!model) return null
  const book = consensus(odds, match)
  const outcomes = blend(model.probs, book)
  const bps = toBps(outcomes)
  const d = model.detail
  const H = match.home, A = match.away
  const fmt = (p) => isFootball ? `${H} ${pct(p.home)} · Draw ${pct(p.draw)} · ${A} ${pct(p.away)}` : `${H} ${pct(p.home)} · ${A} ${pct(p.away)}`
  const signals = [
    { label: isFootball ? 'Model (Elo + Poisson goals)' : 'Model (Elo ratings)', value: fmt(model.probs) },
  ]
  if (book) signals.push({ label: 'Bookmaker consensus', value: `${fmt(book.probs)} (median of ${book.books} bookmakers, margin removed; weight ${Math.round(bookWeight(book.books) * 100)}%)` })
  else signals.push({ label: 'Bookmaker consensus', value: 'Not used (no odds available for this match)' })
  signals.push({ label: 'Strength rating (Elo)', value: `${H} ${d.elo.home} · ${A} ${d.elo.away}` })
  if (isFootball) {
    signals.push({ label: 'Expected goals (model)', value: `${H} ${d.xg.home} · ${A} ${d.xg.away}` })
    if (d.home.played && d.away.played) {
      signals.push({ label: 'League position', value: `${H} ${ord(d.home.position)} · ${A} ${ord(d.away.position)} (of ${d.home.teams})` })
    }
  }
  if (d.home.played && d.away.played) {
    signals.push({ label: 'Points per game', value: isFootball ? `${H} ${d.home.ppg.toFixed(2)} · ${A} ${d.away.ppg.toFixed(2)}` : `Record ${H} ${d.home.w}–${d.home.l} · ${A} ${d.away.w}–${d.away.l}` })
    signals.push({ label: 'Recent form (last 5)', value: `${H} ${d.home.form.join('') || '–'} · ${A} ${d.away.form.join('') || '–'}` })
    if (isFootball) {
      signals.push({ label: 'Goals per game (scored / conceded)', value: `${H} ${per(d.home.gf, d.home.played)} / ${per(d.home.ga, d.home.played)} · ${A} ${per(d.away.gf, d.away.played)} / ${per(d.away.ga, d.away.played)}` })
      signals.push({ label: 'Home / away record', value: `${H} at home ${rec(d.home.home)} · ${A} away ${rec(d.away.away)}` })
    }
  }
  if (isFootball && d.h2h?.length) signals.push({ label: 'Recent meetings', value: d.h2h.map((g) => `${g.home} ${g.score} ${g.away}`).join(' · ') })
  return {
    v: 1,
    method: (isFootball ? 'football-elo-poisson' : 'basketball-elo') + (book ? '+bookmakers' : ''),
    asOf: now,
    outcomes, bps, signals,
    inputs: { model: model.probs, book: book ? { probs: book.probs, books: book.books } : null },
    sources: [
      { name: `${league.name} results (fixturedownload.com), ${d.games.thisSeason} this season + ${d.games.lastSeason} last season`, url: `https://fixturedownload.com/results/${league.slug}` },
      ...(book ? [{ name: 'The Odds API (bookmaker prices)', url: 'https://the-odds-api.com' }] : []),
    ],
    note: 'Injuries, suspensions and lineups are not included (no reliable free source).',
  }
}

/**
 * "ASSET above STRIKE at close" estimate.
 * @param spot      current price
 * @param vol       annualized volatility
 * @param spotSource / volSource  where the numbers came from
 */
export function priceEstimate({ asset, strike, above = true, closeTime, spot, vol, spotSource, volSource }, now = Math.floor(Date.now() / 1000)) {
  const years = Math.max(0, closeTime - now) / (365 * 86400)
  const pAbove = probAbove(spot, strike, vol, years)
  const yes = above ? pAbove : 1 - pAbove
  const bps = toBps({ yes, no: 1 - yes }, 200, 9800)
  const days = (closeTime - now) / 86400
  const move = (strike / spot - 1) * 100
  return {
    v: 1, method: 'price-lognormal', asOf: now,
    outcomes: { yes, no: 1 - yes }, bps,
    inputs: { spot, vol, strike, closeTime },
    signals: [
      { label: 'Current price', value: `$${fmtPrice(spot)} (${spotSource})` },
      { label: 'Strike', value: `$${fmtPrice(strike)} (${move >= 0 ? '+' : ''}${move.toFixed(1)}% from now)` },
      { label: 'Time to close', value: days >= 1 ? `${days.toFixed(1)} days` : `${(days * 24).toFixed(1)} hours` },
      { label: 'Volatility (90-day, annualized)', value: `${Math.round(vol * 100)}%` },
      { label: 'Distance to strike', value: `${Math.abs(sigmas(spot, strike, vol, years)).toFixed(2)} standard deviations ${strike >= spot ? 'above' : 'below'} today` },
    ],
    sources: [{ name: volSource, url: '' }],
    note: 'Lognormal model with no directional view: it measures how far the price must move, not where it will go.',
  }
}

function fmtPrice(x) {
  return x >= 100 ? x.toLocaleString('en-US', { maximumFractionDigits: 0 }) : x >= 1 ? x.toFixed(2) : x.toFixed(4)
}

/** Tag that carries an opening estimate inside a market's on-chain rules text. */
export const ESTIMATE_TAG = '\n\n[callboard-estimate]'
const MAX_RULES = 1200 // contract limit (bytes)

/**
 * Append a compact opening snapshot to rules: method, time, this market's
 * outcome key, final probabilities, and the inputs (model vs bookmakers, or
 * spot / volatility). The full explanation is rebuilt from the same sources.
 */
export function embedEstimate(rules, est, outcome) {
  const r3 = (o) => o && Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v * 1000) / 1000]))
  const snap = { m: est.method, t: est.asOf, o: outcome, p: r3(est.outcomes) }
  if (est.inputs?.model) { snap.mp = r3(est.inputs.model); if (est.inputs.book) { snap.bp = r3(est.inputs.book.probs); snap.bn = est.inputs.book.books } }
  if (est.inputs?.spot) { snap.s = Number(est.inputs.spot.toPrecision(6)); snap.v = Math.round(est.inputs.vol * 1000) / 1000 }
  let out = rules + ESTIMATE_TAG + JSON.stringify(snap)
  if (new TextEncoder().encode(out).length > MAX_RULES) {
    out = rules + ESTIMATE_TAG + JSON.stringify({ m: snap.m, t: snap.t, o: snap.o, p: snap.p })
  }
  if (new TextEncoder().encode(out).length > MAX_RULES) return rules
  return out
}

/** Split rules text into the human part and the opening snapshot (if any). */
export function extractEstimate(rules) {
  const i = rules.indexOf(ESTIMATE_TAG)
  if (i < 0) return { rules, estimate: null }
  try { return { rules: rules.slice(0, i), estimate: JSON.parse(rules.slice(i + ESTIMATE_TAG.length)) } } catch { return { rules: rules.slice(0, i), estimate: null } }
}
