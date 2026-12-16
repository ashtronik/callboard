// Bookmaker consensus from The Odds API (https://the-odds-api.com), used as
// ONE signal next to Callboard's own model, never as the estimate itself.
// Each bookmaker's prices are turned into probabilities and the margin is
// removed (proportional normalisation); the consensus is the median across
// bookmakers. Needs ODDS_API_KEY; without it, or when the API fails or has
// no odds for a match, callers fall back to the model alone.
import { sameTeam } from './teams.mjs'

export const ODDS_SPORT = {
  EPL: 'soccer_epl', LaLiga: 'soccer_spain_la_liga', SerieA: 'soccer_italy_serie_a',
  BL: 'soccer_germany_bundesliga', NBA: 'basketball_nba',
}

/** One API call per league (costs 1 request: 1 region × 1 market). */
export async function fetchLeagueOdds(short, key, fetchImpl = fetch) {
  const sport = ODDS_SPORT[short]
  if (!sport || !key) return null
  const url = `https://api.the-odds-api.com/v4/sports/${sport}/odds/?regions=eu&markets=h2h&oddsFormat=decimal&apiKey=${encodeURIComponent(key)}`
  const res = await fetchImpl(url)
  if (!res.ok) throw new Error(`odds api ${short} → ${res.status}`)
  const events = await res.json()
  return {
    league: short,
    fetchedAt: Math.floor(Date.now() / 1000),
    remaining: res.headers.get('x-requests-remaining'),
    events: events.map((e) => ({
      home: e.home_team, away: e.away_team, kickoff: Math.floor(Date.parse(e.commence_time) / 1000),
      books: (e.bookmakers ?? []).map((b) => {
        const mk = b.markets?.find((m) => m.key === 'h2h')
        if (!mk) return null
        const price = (name) => mk.outcomes.find((o) => o.name === name)?.price
        return { book: b.key, home: price(e.home_team), draw: price('Draw'), away: price(e.away_team) }
      }).filter(Boolean),
    })),
  }
}

/** Implied probabilities of one bookmaker with the margin removed. */
export function demargin(b) {
  const keys = b.draw ? ['home', 'draw', 'away'] : ['home', 'away']
  if (keys.some((k) => !(b[k] > 1))) return null
  const inv = keys.map((k) => 1 / b[k])
  const total = inv.reduce((s, x) => s + x, 0)
  const out = { margin: total - 1 }
  keys.forEach((k, i) => { out[k] = inv[i] / total })
  return out
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2 }

/** Consensus for a match from a league snapshot, or null. */
export function consensus(snapshot, match) {
  if (!snapshot) return null
  const ev = snapshot.events.find((e) => sameTeam(e.home, match.home) && sameTeam(e.away, match.away) &&
    Math.abs(e.kickoff - match.kickoff) < 36 * 3600)
  if (!ev) return null
  const fair = ev.books.map(demargin).filter(Boolean)
  if (!fair.length) return null
  const keys = 'draw' in fair[0] ? ['home', 'draw', 'away'] : ['home', 'away']
  const p = {}
  for (const k of keys) p[k] = median(fair.map((f) => f[k]))
  const s = keys.reduce((a, k) => a + p[k], 0)
  for (const k of keys) p[k] /= s
  return { probs: p, books: fair.length, avgMargin: fair.reduce((a, f) => a + f.margin, 0) / fair.length, fetchedAt: snapshot.fetchedAt }
}
