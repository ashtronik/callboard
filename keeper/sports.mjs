// Real fixtures and results for the match markets open on the first contract.
// Results: fixturedownload.com public JSON feeds (no key). Team crests: ESPN
// public team lists (no key). The keeper only uses results to *propose* an
// outcome, which anyone can dispute on chain.
import { norm } from '../estimate/teams.mjs'
import { LEAGUES, fetchResults, outcomeOf, parseGroup } from '../estimate/leagues.mjs'

export { LEAGUES, outcomeOf, parseGroup }

async function json(url) {
  const res = await fetch(url, { headers: { 'user-agent': 'callboard-keeper' } })
  if (!res.ok) throw new Error(`${url} → ${res.status}`)
  return res.json()
}

export { norm }

/** Map of normalized team name → crest URL for a league. */
export async function crests(league) {
  const d = await json(`https://site.api.espn.com/apis/site/v2/sports/${league.espn}/teams`)
  const map = new Map()
  for (const { team: t } of d.sports[0].leagues[0].teams) {
    const logo = t.logos?.[0]?.href ?? ''
    for (const n of [t.displayName, t.shortDisplayName, t.name, t.location]) if (n) map.set(norm(n), logo)
  }
  return (name) => {
    const k = norm(name)
    if (map.has(k)) return map.get(k)
    for (const [kk, v] of map) if (k.length > 3 && (kk.includes(k) || k.includes(kk))) return v
    return ''
  }
}

/** Fixtures of a league this season as { home, away, kickoff, homeScore, awayScore }. */
export const fixtures = (league) => fetchResults(league.slug)

/** Group key shared by every market of one match. */
export function matchGroup(league, f) {
  const day = new Date(f.kickoff * 1000).toISOString().slice(0, 10)
  return `${league.short}|${day}|${f.home}|${f.away}`
}

/** Outcome for one market of a finished match, or null if no result yet. */
export function resultFor(outcome, f) {
  if (f.homeScore === null || f.homeScore === undefined || f.awayScore === null || f.awayScore === undefined) return null
  const homeWin = f.homeScore > f.awayScore
  const draw = f.homeScore === f.awayScore
  const yes = outcome === 'home' ? homeWin : outcome === 'draw' ? draw : !homeWin && !draw
  return yes ? 'Yes' : 'No'
}
