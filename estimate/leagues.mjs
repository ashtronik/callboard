// Leagues with match markets on the first contract, and their public result feeds
// (fixturedownload.com JSON, no key). Shared by the keeper and the web API.

export const LEAGUES = [
  { slug: 'epl-2026', name: 'Premier League', short: 'EPL', sport: 'soccer', espn: 'soccer/eng.1' },
  { slug: 'la-liga-2026', name: 'La Liga', short: 'LaLiga', sport: 'soccer', espn: 'soccer/esp.1' },
  { slug: 'serie-a-2026', name: 'Serie A', short: 'SerieA', sport: 'soccer', espn: 'soccer/ita.1' },
  { slug: 'bundesliga-2026', name: 'Bundesliga', short: 'BL', sport: 'soccer', espn: 'soccer/ger.1' },
  { slug: 'nba-2026', name: 'NBA', short: 'NBA', sport: 'basketball', espn: 'basketball/nba' },
]

/** The same leagues on The Odds API. */
export const ODDS_SPORT = {
  EPL: 'soccer_epl', LaLiga: 'soccer_spain_la_liga', SerieA: 'soccer_italy_serie_a',
  BL: 'soccer_germany_bundesliga', NBA: 'basketball_nba',
}

/** Last season's feed slug, e.g. epl-2026 → epl-2025. */
export const previousSlug = (slug) => slug.replace(/(\d{4})$/, (y) => String(Number(y) - 1))

/** Fixtures / results as { home, away, kickoff (unix s), homeScore, awayScore }. */
export async function fetchResults(slug, fetchImpl = fetch) {
  const res = await fetchImpl(`https://fixturedownload.com/feed/json/${slug}`, { headers: { 'user-agent': 'callboard-keeper' } })
  if (!res.ok) throw new Error(`fixturedownload ${slug} → ${res.status}`)
  const rows = await res.json()
  return rows.map((r) => ({
    home: r.HomeTeam,
    away: r.AwayTeam,
    kickoff: Math.floor(Date.parse(r.DateUtc.replace(' ', 'T')) / 1000),
    homeScore: r.HomeTeamScore,
    awayScore: r.AwayTeamScore,
  }))
}

/** This season and last season for a league. */
export async function leagueData(league, fetchImpl = fetch) {
  const [current, previous] = await Promise.all([
    fetchResults(league.slug, fetchImpl),
    fetchResults(previousSlug(league.slug), fetchImpl).catch(() => []),
  ])
  return { current, previous }
}

/** Group key fields of a match market: "EPL|2026-12-20|Arsenal|Man Utd". */
export function parseGroup(g) {
  const [short, day, home, away] = g.split('|')
  return { short, day, home, away }
}

/**
 * Which outcome a match market is about. Understands the current wording and
 * the older one ("X win vs Y?", "Y win at X?", "X vs Y ends in a draw?",
 * "X beat the Y?"), so markets opened before the change still settle.
 */
export function outcomeOf(question, group) {
  if (/ ends? in a draw\?$/.test(question)) return 'draw'
  if (question.includes(' win at ')) return 'away'
  const away = group ? parseGroup(group).away : null
  if (away && question.startsWith(`Will ${away} beat `)) return 'away'
  return 'home'
}
