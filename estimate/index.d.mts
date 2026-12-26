// Types for the estimate engine (plain ESM JavaScript, shared with the keeper).
export type Probs = Record<string, number>
export interface Signal { label: string; value: string }
export interface Source { name: string; url: string }
export interface Estimate {
  v: number
  method: string
  asOf: number
  outcomes: Probs
  bps: Record<string, number>
  signals: Signal[]
  sources: Source[]
  note?: string
  inputs?: unknown
}
/** Compact opening snapshot stored in a market's rules on chain. */
export interface OpeningSnapshot {
  m: string; t: number; o: string; p: Probs
  mp?: Probs; bp?: Probs; bn?: number; s?: number; v?: number
}
export interface League { slug: string; name: string; short: string; sport: string; espn: string }
export interface ResultRow { home: string; away: string; kickoff: number; homeScore: number | null; awayScore: number | null }

export const LEAGUES: League[]
/** The Odds API's name for each league, by its short name. */
export const ODDS_SPORT: Record<'EPL' | 'LaLiga' | 'SerieA' | 'BL' | 'NBA', string>
export function previousSlug(slug: string): string
export function leagueData(league: League): Promise<{ current: ResultRow[]; previous: ResultRow[] }>
export function matchEstimate(league: League, match: { home: string; away: string; kickoff: number }, data: { current: ResultRow[]; previous: ResultRow[] }, odds: unknown, now?: number): Estimate | null
export function priceEstimate(a: { asset: string; strike: number; above?: boolean; closeTime: number; spot: number; vol: number; spotSource: string; volSource: string }, now?: number): Estimate
export function dailyCloses(asset: string): Promise<{ closes: number[]; source: string }>
export function annualVol(closes: number[]): number
export function spotPrice(asset: string): Promise<number>
export function embedEstimate(rules: string, est: Estimate, outcome: string): string
export function extractEstimate(rules: string): { rules: string; estimate: OpeningSnapshot | null }
export function norm(s: string): string
export function sameTeam(a: string, b: string): boolean
export const ESTIMATE_TAG: string
export function parseGroup(g: string): { short: string; day: string; home: string; away: string }
export function outcomeOf(question: string, group: string): 'home' | 'draw' | 'away'
