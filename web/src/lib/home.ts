// What the front page picks out of everything there is.
import { chanceOf, inPhase, phaseOf, sidesOf, tabsOf, type Match } from './bets'
import { categoryOf } from './categories'
import { outcomeOf, type Market } from './chain'
import { displayQuestion } from './groups'
import { OPEN_IN_PLAY } from './liveRules'

export const isOpen = (m: Market, now: number) => !outcomeOf(m) && Number(m.close_time) * 1000 > now

/** Old match markets have their own prices, not real ones. They are left to search, Portfolio and their own page. */
const isOldMatch = (m: Market) => !!m.group

/** Our own price markets from before this opened at a fixed rule, not at an estimate, so they are not put forward. */
const ESTIMATES_SINCE = Date.parse('2026-12-17T00:00:00Z') / 1000
const isTrusted = (m: Market) => m.kind.tag !== 'Price' || Number(m.created_at) >= ESTIMATES_SINCE

const byVolume = (a: Market, b: Market) => (a.volume === b.volume ? Number(a.close_time - b.close_time) : a.volume > b.volume ? -1 : 1)

/** The most traded open markets, starting with one of each category. */
export function trendingOf(markets: Market[], now: number, count = 4): Market[] {
  const all = markets.filter((m) => isOpen(m, now) && !isOldMatch(m) && isTrusted(m)).sort(byVolume)
  const seen = new Set<string>()
  const first = all.filter((m) => !seen.has(categoryOf(m)) && !!seen.add(categoryOf(m)))
  return [...first, ...all.filter((m) => !first.includes(m))].slice(0, count)
}

export type Sort = 'trending' | 'closing' | 'new'

/** The list of markets. Closed ones and old match markets only show when somebody searches for them. */
export function listOf(markets: Market[], { cat, q, sort }: { cat: string; q: string; sort: Sort }, now: number): Market[] {
  const words = q.trim().toLowerCase()
  const found = markets.filter((m) => (cat === 'All' || categoryOf(m) === cat)
    && (words ? `${m.question} ${displayQuestion(m)}`.toLowerCase().includes(words) : !isOldMatch(m) && isOpen(m, now)))
  const order = {
    trending: (a: Market, b: Market) => Number(isTrusted(b)) - Number(isTrusted(a)) || byVolume(a, b),
    closing: (a: Market, b: Market) => Number(a.close_time - b.close_time),
    new: (a: Market, b: Market) => Number(b.id - a.id),
  }[sort]
  return found.sort((a, b) => Number(isOpen(b, now)) - Number(isOpen(a, now)) || order(a, b))
}

/** Open markets in each category, the same ones the list shows. */
export function countsOf(markets: Market[], now: number): Record<string, number> {
  const n: Record<string, number> = {}
  for (const m of markets) if (!isOldMatch(m) && isOpen(m, now)) n[categoryOf(m)] = (n[categoryOf(m)] ?? 0) + 1
  return n
}

const PLACE = { live: 0, upcoming: 1, finished: 2 }
/** Matches with a team of that name: playing first, then the next ones, then the finished ones. */
export function matchesNamed(matches: Match[], q: string, now: number): Match[] {
  const words = q.trim().toLowerCase()
  if (!words) return []
  return matches.filter((m) => [m.home, m.away].some((t) => `${t.name} | ${t.short}`.toLowerCase().includes(words)))
    .sort((a, b) => PLACE[phaseOf(a, now)] - PLACE[phaseOf(b, now)] || a.kickoff - b.kickoff)
}

const isPriced = (m: Match) => sidesOf(m).some((s) => s.bet.price)

/** The match for the top of the page: one in play that can be bet on, else the next one, else one that is only being played. */
export function featuredOf(matches: Match[], now: number): Match | null {
  const inOrder = [...matches].sort((a, b) => a.kickoff - b.kickoff || a.id.localeCompare(b.id))
  const live = inOrder.filter((m) => phaseOf(m, now) === 'live'), next = inOrder.filter((m) => phaseOf(m, now) === 'upcoming')
  return live.find((m) => OPEN_IN_PLAY[m.league] && !m.closing && isPriced(m)) ?? next.find(isPriced) ?? live[0] ?? next[0] ?? null
}

/** Two more bets for that match, the most even of their kind. The ones already shown stay while they run, so rows don't jump. */
export function extrasOf(m: Match, shown: string[], count = 2): string[] {
  const runs = (pick: string) => m.bets.some((b) => b.pick === pick && (b.status === 'open' || b.status === 'paused'))
  const kept = shown.filter(runs)
  for (const tab of tabsOf(m)) {
    if (kept.length >= count) break
    if (tab.name === 'Players' || tab.bets.some((b) => kept.includes(b.pick))) continue
    const even = tab.bets.filter((b) => b.status === 'open' && b.price).sort((a, b) => Math.abs(50 - chanceOf(a)!) - Math.abs(50 - chanceOf(b)!))[0]
    if (even) kept.push(even.pick)
  }
  return kept.slice(0, count)
}

/** Things to type, about teams that really play soon. Arsenal as long as it does, because everybody knows it. */
export function examplesFrom(matches: Match[], now: number): { team: string; bets: string[] } {
  const next = inPhase(matches, 'upcoming', now)
  const teams = next.flatMap((m) => [m.home.short, m.away.short])
  const arsenal = next.find((m) => [m.home.short, m.away.short].includes('Arsenal'))
  const team = arsenal || !teams.length ? 'Arsenal' : teams[0]
  return { team, bets: [`10 on ${team} to win`, ...(arsenal ? ['5 on Saka to score'] : []), '15 on bitcoin'] }
}
