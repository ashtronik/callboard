// Real fixtures and results for match markets.
// Fixtures + results: fixturedownload.com public JSON feeds (no key).
// Team crests: ESPN public team lists (no key). Both are read-only sources;
// the keeper only uses them to open markets and to *propose* results, which
// anyone can dispute on chain.
import { norm } from '../estimate/teams.mjs'
import { LEAGUES, fetchResults, outcomeOf, parseGroup, previousSlug } from '../estimate/leagues.mjs'

export { LEAGUES, outcomeOf, parseGroup, previousSlug }

export const resultsUrl = (slug) => `https://fixturedownload.com/results/${slug}`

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

/** Fixtures of a league (this season by default) as { home, away, kickoff, homeScore, awayScore }. */
export const fixtures = (league, slug = league.slug) => fetchResults(slug)

/** Group key shared by every market of one match. */
export function matchGroup(league, f) {
  const day = new Date(f.kickoff * 1000).toISOString().slice(0, 10)
  return `${league.short}|${day}|${f.home}|${f.away}`
}


/**
 * Markets to open for a fixture. Football: home / draw / away; basketball: one
 * market on the home team. Opening odds come from `bps` (Callboard's estimate,
 * see estimate/), e.g. { home: 5200, draw: 2500, away: 2300 }; they sum to
 * 10,000 so the group opens coherent. Trading moves each market from there.
 */
export function marketsFor(league, f, crestOf, bps) {
  const when = new Date(f.kickoff * 1000).toUTCString().replace(':00 GMT', ' UTC')
  const base = `${league.name}, ${f.home} vs ${f.away}, kick-off ${when}.`
  const tail = ' If the match is not played or finished by 48 hours after the scheduled start, this market resolves Invalid.'
  const src = resultsUrl(league.slug)
  const group = matchGroup(league, f)
  // Trading closes at kick-off / tip-off.
  const close = f.kickoff
  if (league.sport === 'basketball') {
    return [{
      outcome: 'home', question: questionFor('home', f, league), group, close, source: src, image: crestOf(f.home), yes_bps: bps.home,
      rules: `${base.replace('kick-off', 'tip-off')} Resolves YES if the ${f.home} win the game, including overtime. Resolves NO if the ${f.away} win.${tail}`,
    }]
  }
  return [
    { outcome: 'home', question: questionFor('home', f, league), yes_bps: bps.home, image: crestOf(f.home),
      rules: `${base} Resolves YES if ${f.home} win in regular time (90 minutes plus stoppage time). A draw or an ${f.away} win resolves NO.${tail}` },
    { outcome: 'draw', question: questionFor('draw', f, league), yes_bps: bps.draw, image: '',
      rules: `${base} Resolves YES if the score is level after regular time (90 minutes plus stoppage time). Any other result resolves NO.${tail}` },
    { outcome: 'away', question: questionFor('away', f, league), yes_bps: bps.away, image: crestOf(f.away),
      rules: `${base} Resolves YES if ${f.away} win in regular time (90 minutes plus stoppage time). A draw or a ${f.home} win resolves NO.${tail}` },
  ].map((m) => ({ ...m, group, close, source: src }))
}

/** Natural question for one outcome of a match. */
export function questionFor(outcome, f, league) {
  if (league.sport === 'basketball') return `Will the ${f.home} beat the ${f.away}?`
  if (outcome === 'draw') return `Will ${f.home} vs ${f.away} end in a draw?`
  return outcome === 'home' ? `Will ${f.home} beat ${f.away}?` : `Will ${f.away} beat ${f.home}?`
}

/** Outcome for one market of a finished match, or null if no result yet. */
export function resultFor(outcome, f) {
  if (f.homeScore === null || f.homeScore === undefined || f.awayScore === null || f.awayScore === undefined) return null
  const homeWin = f.homeScore > f.awayScore
  const draw = f.homeScore === f.awayScore
  const yes = outcome === 'home' ? homeWin : outcome === 'draw' ? draw : !homeWin && !draw
  return yes ? 'Yes' : 'No'
}
