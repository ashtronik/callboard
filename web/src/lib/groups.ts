// Groups match markets (same `group` key) into one event for match cards.
import { outcomeOf, priceYesBps, type Market } from './chain'
import crests from '../data/crests.json'

const CRESTS = crests as Record<string, string>
export const crestFor = (team: string) => CRESTS[team] ?? ''

export const LEAGUES: Record<string, { name: string; color: string }> = {
  EPL: { name: 'Premier League', color: '#3d195b' },
  LaLiga: { name: 'La Liga', color: '#ee3a43' },
  SerieA: { name: 'Serie A', color: '#0a7cc1' },
  BL: { name: 'Bundesliga', color: '#d20515' },
  NBA: { name: 'NBA', color: '#1d428a' },
}

export interface MatchEvent {
  key: string
  league: string
  day: string
  home: string
  away: string
  kickoff: number
  homeMkt?: Market
  drawMkt?: Market
  awayMkt?: Market
  homeImg: string
  awayImg: string
  volume: bigint
  resolved: boolean
}

/** Which outcome of its match a market is. Same rules as estimate/leagues.mjs (old + new wording). */
export function outcomeKind(m: Market): 'home' | 'draw' | 'away' {
  if (/ ends? in a draw\?$/.test(m.question)) return 'draw'
  if (m.question.includes(' win at ')) return 'away'
  const away = m.group.split('|')[3]
  if (away && m.question.startsWith(`Will ${away} beat `)) return 'away'
  return 'home'
}

/**
 * The question as people read it. Match markets are worded from their
 * structured teams + outcome (older markets on chain say "X win at Y?");
 * price markets get a leading "Will". The on-chain text still defines the
 * market; it is shown with the rules.
 */
export function displayQuestion(m: Market): string {
  const [league, , home, away] = m.group ? m.group.split('|') : []
  if (away) {
    if (league === 'NBA') return `Will the ${home} beat the ${away}?`
    const k = outcomeKind(m)
    if (k === 'draw') return `Will ${home} vs ${away} end in a draw?`
    return k === 'home' ? `Will ${home} beat ${away}?` : `Will ${away} beat ${home}?`
  }
  const price = /^([A-Z]{2,6}) (above|below) (.+)\?$/.exec(m.question)
  if (price) return `Will ${price[1]} be ${price[2]} ${price[3]}?`
  return m.question
}

export function groupEvents(markets: Market[]): MatchEvent[] {
  const map = new Map<string, MatchEvent>()
  for (const m of markets) {
    if (!m.group) continue
    const [league, day, home, away] = m.group.split('|')
    if (!away) continue
    const ev = map.get(m.group) ?? {
      key: m.group, league, day, home, away, kickoff: Number(m.close_time), homeImg: crestFor(home), awayImg: crestFor(away), volume: 0n, resolved: true,
    }
    const k = outcomeKind(m)
    if (k === 'home') { ev.homeMkt = m; ev.homeImg = m.image || ev.homeImg }
    if (k === 'draw') ev.drawMkt = m
    if (k === 'away') { ev.awayMkt = m; ev.awayImg = m.image || ev.awayImg }
    ev.volume += m.volume
    ev.resolved = ev.resolved && outcomeOf(m) !== null
    map.set(m.group, ev)
  }
  return [...map.values()]
}

/**
 * Display probabilities for an event. The three football markets are priced
 * separately, so they can sum to slightly more or less than 100%; we show
 * each market's own price, like other prediction markets do.
 */
export function eventPrices(ev: MatchEvent) {
  const p = (m?: Market) => (m ? Math.round(priceYesBps(m) / 100) : null)
  return { home: p(ev.homeMkt), draw: p(ev.drawMkt), away: p(ev.awayMkt) }
}

/** Basketball events have one market (home win); away = 100 - home. */
export function isTwoWay(ev: MatchEvent) {
  return ev.league === 'NBA'
}
