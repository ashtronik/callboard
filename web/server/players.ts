// The players of a match, from ESPN's squads: who a bookmaker's name means,
// and the wording of a bet on them.
import type { PlayerBet, Side, Stat } from './bets.js'
import { espn, type League, type Match } from './match.js'
import { remember } from './remember.js'

export interface Player {
  /** ESPN's number for the player. */
  id: string
  name: string
  team: Side
  /** Shirt number, or "" when ESPN has none. */
  shirt: string
  /** Address of a photo, or "" when ESPN has none. */
  photo: string
}

interface Athlete { id?: string; displayName?: string; jersey?: string; headshot?: { href?: string } }
/** Basketball lists players; football groups them by position. */
interface Roster { athletes?: (Athlete & { items?: Athlete[] })[] }

export function readSquad(r: Roster, team: Side): Player[] {
  return (r.athletes ?? []).flatMap((a) => a.items ?? [a]).flatMap((a) =>
    a.id && a.displayName
      ? [{ id: a.id, name: a.displayName, team, shirt: a.jersey ?? '', photo: a.headshot?.href?.startsWith('https://') ? a.headshot.href : '' }]
      : [])
}

const SQUAD_FOR = 3 * 3_600_000
const squad = (league: League, teamId: string, side: Side) =>
  remember(`squad:${league}:${teamId}:${side}`, SQUAD_FOR, async () => {
    const players = readSquad((await espn(league, `teams/${teamId}/roster`)) as Roster, side)
    if (!players.length) throw new Error('espn: empty squad')
    return players
  })

/** Everyone in both squads. */
export const fetchPlayers = async (m: Match): Promise<Player[]> =>
  (await Promise.all([squad(m.league, m.home.id, 'home'), squad(m.league, m.away.id, 'away')])).flat()

// ---------- names ----------

/** Letters that don't lose their accent by themselves. */
const LETTERS: Record<string, string> = { ø: 'o', đ: 'd', ð: 'd', ł: 'l', ı: 'i', ß: 'ss', æ: 'ae', œ: 'oe', þ: 'th' }
/** Parts of a name some lists leave out. */
const EXTRA = new Set(['jr', 'sr', 'ii', 'iii', 'iv'])

export const nameWords = (name: string): string[] =>
  name.toLowerCase().replace(/[øđðłıßæœþ]/g, (c) => LETTERS[c]).normalize('NFKD').replace(/[\u0300-\u036f'’.]/g, '')
    .split(/[^a-z]+/).filter((w) => w && !EXTRA.has(w))

/**
 * The one player a name means, or null. Tried in order: the same letters
 * ("Dasilva" for "da Silva"); one name with some words left out ("Gabriel" for
 * "Gabriel Magalhães"); the same surname and first letter ("Joseph Willock"
 * for "Joe Willock"), if nobody else in the match has that surname. When two
 * players fit, nobody is chosen: a bet on the wrong player is worse than none.
 */
export function findPlayer(name: string, players: Player[]): Player | null {
  const wanted = nameWords(name)
  if (!wanted.length) return null
  const all = players.map((p) => ({ p, words: nameWords(p.name) })).filter((x) => x.words.length)
  const only = (list: typeof all) => (list.length === 1 ? list[0] : null)
  const inside = (a: string[], b: string[]) => a.every((w) => b.includes(w))

  const same = all.filter((x) => x.words.join('') === wanted.join(''))
  if (same.length) return only(same)?.p ?? null
  const part = all.filter((x) => inside(x.words, wanted) || inside(wanted, x.words))
  if (part.length) return only(part)?.p ?? null
  if (wanted.length < 2) return null
  const family = only(all.filter((x) => x.words.at(-1) === wanted.at(-1)))
  return family && family.words.length > 1 && family.words[0][0] === wanted[0][0] ? family.p : null
}

// ---------- wording ----------

const UNIT: Record<Stat, string> = {
  goals: '', assists: 'assists', shots: 'shots on target', cards: '', points: 'points', rebounds: 'rebounds', threes: 'three-pointers',
}

/** Short wording for a page that already names the match: "Bukayo Saka to score". */
export function playerLabel(b: PlayerBet, league: League, p: Player): string {
  if (league === 'NBA') return `${p.name} over ${b.line} ${UNIT[b.stat]}`
  const atLeast = Math.ceil(Number(b.line))
  if (b.stat === 'cards') return `${p.name} to be booked`
  if (b.stat === 'goals') return `${p.name} to score${atLeast > 1 ? ` ${atLeast} or more` : ''}`
  if (atLeast > 1) return `${p.name} to have ${atLeast} or more ${UNIT[b.stat]}`
  return `${p.name} to have ${b.stat === 'shots' ? 'a shot on target' : 'an assist'}`
}

/** Full wording, stored on Stellar with the bet. */
export const playerQuestion = (b: PlayerBet, m: Match, p: Player) =>
  `${playerLabel(b, m.league, p)} v ${m[p.team === 'home' ? 'away' : 'home'].short}`
