// Football (soccer) match model: home / draw / away probabilities from real
// past results. Two models, blended:
//  1. Poisson goals (Maher attack/defence strengths, recent games weigh more,
//     Dixon–Coles low-score correction) → full score distribution.
//  2. Elo ratings (goal-difference weighted) → who is stronger; turned into a
//     score distribution with the same expected total goals as model 1.
// Bookmaker consensus (optional, see odds.mjs) is a separate signal blended
// in by `combine`. Nothing here uses injuries or lineups: no reliable free
// source, so they are not claimed.

const HALF_LIFE_DAYS = 180   // a game this old counts half as much
const PRIOR_GAMES = 4        // shrink strengths toward league average
const NEW_TEAM_ATT = 0.85    // teams with no games last season (promoted)
const NEW_TEAM_DEF = 1.15
const RHO = -0.08            // Dixon–Coles correction for 0-0, 1-0, 0-1, 1-1
const ELO_K = 20, ELO_HOME = 60, ELO_START = 1500, ELO_NEW = 1420
const MAX_GOALS = 10

/** Result rows: { home, away, kickoff (unix s), homeScore, awayScore }. Only finished games count. */
export function finished(rows, before) {
  return rows.filter((r) => r.homeScore !== null && r.homeScore !== undefined && r.awayScore !== null && r.awayScore !== undefined && r.kickoff < before)
    .sort((a, b) => a.kickoff - b.kickoff)
}

function poissonPmf(l, k) {
  let p = Math.exp(-l)
  for (let i = 1; i <= k; i++) p *= l / i
  return p
}

/** Home / draw / away from expected goals, with the Dixon–Coles correction. */
export function scoreProbs(lh, la) {
  let h = 0, d = 0, a = 0
  for (let i = 0; i <= MAX_GOALS; i++) {
    for (let j = 0; j <= MAX_GOALS; j++) {
      let p = poissonPmf(lh, i) * poissonPmf(la, j)
      if (i === 0 && j === 0) p *= 1 - lh * la * RHO
      else if (i === 0 && j === 1) p *= 1 + lh * RHO
      else if (i === 1 && j === 0) p *= 1 + la * RHO
      else if (i === 1 && j === 1) p *= 1 - RHO
      if (i > j) h += p; else if (i === j) d += p; else a += p
    }
  }
  const s = h + d + a
  return { home: h / s, draw: d / s, away: a / s }
}

/** Attack / defence strengths and home factor, fitted on time-weighted games. */
export function fitPoisson(games, now, lastSeasonTeams) {
  const w = games.map((g) => Math.pow(0.5, (now - g.kickoff) / 86400 / HALF_LIFE_DAYS))
  const teams = [...new Set(games.flatMap((g) => [g.home, g.away]))]
  let sw = 0, sg = 0
  games.forEach((g, i) => { sw += w[i] * 2; sg += w[i] * (g.homeScore + g.awayScore) })
  const m = sg / sw || 1.35 // goals per team per game
  const att = {}, def = {}, priorA = {}, priorD = {}
  for (const t of teams) {
    const fresh = lastSeasonTeams && !lastSeasonTeams.has(t)
    priorA[t] = fresh ? NEW_TEAM_ATT : 1
    priorD[t] = fresh ? NEW_TEAM_DEF : 1
    att[t] = priorA[t]; def[t] = priorD[t]
  }
  let home = 1.2
  for (let it = 0; it < 60; it++) {
    const na = {}, nd = {}
    for (const t of teams) {
      let gs = PRIOR_GAMES * m * priorA[t], es = PRIOR_GAMES * m
      let gc = PRIOR_GAMES * m * priorD[t], ec = PRIOR_GAMES * m
      games.forEach((g, i) => {
        if (g.home === t) { gs += w[i] * g.homeScore; es += w[i] * m * def[g.away] * home; gc += w[i] * g.awayScore; ec += w[i] * m * att[g.away] }
        else if (g.away === t) { gs += w[i] * g.awayScore; es += w[i] * m * def[g.home]; gc += w[i] * g.homeScore; ec += w[i] * m * att[g.home] * home }
      })
      na[t] = gs / es; nd[t] = gc / ec
    }
    const meanA = teams.reduce((s, t) => s + na[t], 0) / teams.length
    for (const t of teams) { att[t] = na[t] / meanA; def[t] = nd[t] * meanA }
    let hg = 0, he = 0
    games.forEach((g, i) => { hg += w[i] * g.homeScore; he += w[i] * m * att[g.home] * def[g.away] })
    home = Math.min(1.6, Math.max(1, hg / he))
  }
  return { m, att, def, home }
}

export function expectedGoals(fit, homeTeam, awayTeam) {
  const a = (t, k) => fit[k][t] ?? (k === 'att' ? NEW_TEAM_ATT : NEW_TEAM_DEF)
  return {
    home: fit.m * a(homeTeam, 'att') * a(awayTeam, 'def') * fit.home,
    away: fit.m * a(awayTeam, 'att') * a(homeTeam, 'def'),
  }
}

/** Elo ratings after replaying games in order. */
export function eloRatings(games, lastSeasonTeams) {
  const r = {}
  const get = (t) => (r[t] ??= lastSeasonTeams && !lastSeasonTeams.has(t) ? ELO_NEW : ELO_START)
  for (const g of games) {
    const dr = get(g.home) + ELO_HOME - get(g.away)
    const we = 1 / (1 + Math.pow(10, -dr / 400))
    const res = g.homeScore > g.awayScore ? 1 : g.homeScore === g.awayScore ? 0.5 : 0
    const gd = Math.abs(g.homeScore - g.awayScore)
    const mult = gd <= 1 ? 1 : gd === 2 ? 1.5 : (11 + gd) / 8
    const delta = ELO_K * mult * (res - we)
    r[g.home] += delta; r[g.away] -= delta
  }
  return r
}

/** Score distribution whose expected points share (H + D/2) matches the Elo expectation. */
export function eloProbs(eloHome, eloAway, totalGoals) {
  const we = 1 / (1 + Math.pow(10, -(eloHome + ELO_HOME - eloAway) / 400))
  let lo = -3, hi = 3, p = null
  for (let i = 0; i < 50; i++) {
    const s = (lo + hi) / 2
    const lh = Math.max(0.05, (totalGoals + s) / 2), la = Math.max(0.05, (totalGoals - s) / 2)
    p = scoreProbs(lh, la)
    if (p.home + p.draw / 2 < we) lo = s; else hi = s
  }
  return { ...p, expected: we }
}

/** League table, form and records from this season's finished games. */
export function teamStats(seasonGames, team) {
  let w = 0, d = 0, l = 0, gf = 0, ga = 0, hw = 0, hd = 0, hl = 0, aw = 0, ad = 0, al = 0
  const form = []
  for (const g of seasonGames) {
    const isH = g.home === team, isA = g.away === team
    if (!isH && !isA) continue
    const f = isH ? g.homeScore : g.awayScore, a = isH ? g.awayScore : g.homeScore
    gf += f; ga += a
    const r = f > a ? 'W' : f === a ? 'D' : 'L'
    form.push(r)
    if (r === 'W') { w++; isH ? hw++ : aw++ } else if (r === 'D') { d++; isH ? hd++ : ad++ } else { l++; isH ? hl++ : al++ }
  }
  const played = w + d + l
  return { played, w, d, l, gf, ga, points: 3 * w + d, ppg: played ? (3 * w + d) / played : 0, form: form.slice(-5), home: [hw, hd, hl], away: [aw, ad, al] }
}

export function table(seasonGames) {
  const teams = [...new Set(seasonGames.flatMap((g) => [g.home, g.away]))]
  return teams.map((t) => ({ team: t, ...teamStats(seasonGames, t) }))
    .sort((a, b) => b.points - a.points || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf)
}

/**
 * Model estimate for one match.
 * @param {{home:string, away:string, kickoff:number}} match
 * @param {{current: any[], previous: any[]}} data  result rows of this and last season
 */
export function footballModel(match, data, now = Math.floor(Date.now() / 1000)) {
  const prev = finished(data.previous ?? [], now)
  const cur = finished(data.current ?? [], now)
  const lastSeasonTeams = prev.length ? new Set(prev.flatMap((g) => [g.home, g.away])) : null
  const games = [...prev, ...cur]
  if (cur.length + prev.length < 30) return null
  const fit = fitPoisson(games, now, lastSeasonTeams)
  const xg = expectedGoals(fit, match.home, match.away)
  const pois = scoreProbs(xg.home, xg.away)
  const elo = eloRatings(games, lastSeasonTeams)
  const eh = elo[match.home] ?? ELO_NEW, ea = elo[match.away] ?? ELO_NEW
  const ep = eloProbs(eh, ea, xg.home + xg.away)
  const p = { home: (pois.home + ep.home) / 2, draw: (pois.draw + ep.draw) / 2, away: (pois.away + ep.away) / 2 }
  const tbl = table(cur)
  const pos = (t) => tbl.findIndex((r) => r.team === t) + 1
  const h2h = games.filter((g) => (g.home === match.home && g.away === match.away) || (g.home === match.away && g.away === match.home)).slice(-4)
    .map((g) => ({ home: g.home, away: g.away, score: `${g.homeScore}-${g.awayScore}`, date: new Date(g.kickoff * 1000).toISOString().slice(0, 10) }))
  return {
    probs: p,
    parts: { poisson: pois, elo: { home: ep.home, draw: ep.draw, away: ep.away } },
    detail: {
      xg: { home: round2(xg.home), away: round2(xg.away) },
      elo: { home: Math.round(eh), away: Math.round(ea) },
      homeAdvantage: round2(fit.home),
      home: { position: pos(match.home), teams: tbl.length, ...teamStats(cur, match.home) },
      away: { position: pos(match.away), teams: tbl.length, ...teamStats(cur, match.away) },
      h2h,
      games: { thisSeason: cur.length, lastSeason: prev.length },
    },
  }
}

/** Basketball: Elo with home advantage and margin-of-victory weighting. */
export function basketballModel(match, data, now = Math.floor(Date.now() / 1000)) {
  const games = [...finished(data.previous ?? [], now), ...finished(data.current ?? [], now)]
  if (games.length < 50) return null
  const r = {}
  const get = (t) => (r[t] ??= 1500)
  const HOME = 70
  for (const g of games) {
    const dr = get(g.home) + HOME - get(g.away)
    const we = 1 / (1 + Math.pow(10, -dr / 400))
    const res = g.homeScore > g.awayScore ? 1 : 0
    const mov = Math.abs(g.homeScore - g.awayScore)
    const mult = Math.pow(mov + 3, 0.8) / (7.5 + 0.006 * Math.abs(res ? dr : -dr))
    const delta = 20 * mult * (res - we)
    r[g.home] += delta; r[g.away] -= delta
  }
  const eh = get(match.home), ea = get(match.away)
  const ph = 1 / (1 + Math.pow(10, -(eh + HOME - ea) / 400))
  const cur = finished(data.current ?? [], now)
  return {
    probs: { home: ph, away: 1 - ph },
    detail: {
      elo: { home: Math.round(eh), away: Math.round(ea) },
      home: teamStats(cur, match.home), away: teamStats(cur, match.away),
      games: { thisSeason: cur.length, lastSeason: games.length - cur.length },
    },
  }
}

const round2 = (x) => Math.round(x * 100) / 100
