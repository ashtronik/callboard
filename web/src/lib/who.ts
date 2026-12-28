// Finds the teams and players somebody named. It only finds them: what the
// person wants with them is worked out in ask.ts.
import { isTwoWay } from './liveRules'
import type { League, Match, Names, Team } from './bets'
import { has, plain } from './words'

export interface Club { key: string; league: League; team: Team }
export interface Person { id: string; name: string; club: string; words: string[] }

export const clubKey = (league: League, team: Pick<Team, 'id'>) => `${league}:${team.id}`

/** Names people use that are not part of the full name. */
const NICKNAMES: Record<string, string> = {
  gunners: 'Arsenal', toffees: 'Everton', magpies: 'Newcastle United', toon: 'Newcastle United', cherries: 'AFC Bournemouth', seagulls: 'Brighton & Hove Albion',
  cottagers: 'Fulham', 'black cats': 'Sunderland', bees: 'Brentford', 'tractor boys': 'Ipswich Town', 'sky blues': 'Coventry City', 'red devils': 'Manchester United',
  'man u': 'Manchester United', 'man united': 'Manchester United', 'man utd': 'Manchester United', 'manchester utd': 'Manchester United', 'man city': 'Manchester City',
  spurs: 'Tottenham Hotspur', 'tottenham spurs': 'Tottenham Hotspur', hotspur: 'Tottenham Hotspur', villa: 'Aston Villa', palace: 'Crystal Palace', forest: 'Nottingham Forest', 'notts forest': 'Nottingham Forest',
  okc: 'Oklahoma City Thunder', gsw: 'Golden State Warriors', dubs: 'Golden State Warriors', wolves: 'Minnesota Timberwolves', twolves: 'Minnesota Timberwolves',
  sixers: 'Philadelphia 76ers', philly: 'Philadelphia 76ers', cavs: 'Cleveland Cavaliers', mavs: 'Dallas Mavericks', pels: 'New Orleans Pelicans',
  grizz: 'Memphis Grizzlies', clips: 'LA Clippers', blazers: 'Portland Trail Blazers', 'los angeles': 'LA Clippers', la: 'Los Angeles Lakers',
  barca: 'Barcelona', atleti: 'Atlético Madrid', bilbao: 'Athletic Club', 'athletic bilbao': 'Athletic Club', betis: 'Real Betis', celta: 'Celta Vigo', sociedad: 'Real Sociedad', depor: 'Deportivo',
  inter: 'Internazionale', juve: 'Juventus', boro: 'Middlesbrough', 'sheff utd': 'Sheffield United', 'sheff united': 'Sheffield United', hammers: 'West Ham United',
  niners: 'San Francisco 49ers', pats: 'New England Patriots', bucs: 'Tampa Bay Buccaneers', jags: 'Jacksonville Jaguars',
}
/** "City" and "United" alone are the Manchester clubs, but not in "Leicester City". */
const ALONE = /(?<=^|\b(?:on|back|backing|and|or|v|vs|beat|beats|against|at|think|reckon|for|of|the|that|will|if|do|does|today|tonight|tomorrow|(?:sun|mon|tues|wednes|thurs|fri|satur)day) )(city|united)\b/g
const SAME_PERSON: Record<string, string> = { sga: 'gilgeous', wemby: 'wembanyama', steph: 'stephen', kd: 'durant', vvd: 'dijk' }

const aliases = (c: Club): string[] => {
  const full = plain(c.team.name), short = plain(c.team.short)
  const place = isTwoWay(c.league) && full.endsWith(` ${short}`) ? full.slice(0, -short.length - 1) : ''
  const bare = full.replace(/^afc | (united|city|town|hotspur|hove albion)$/g, '')
  // Two clubs each, so the answer asks which one.
  const shared = /^(?:real|atletico) (madrid)$|^(paris) /.exec(full)
  // "Manchester" alone could be either club.
  return [full, short, place, bare, shared?.[1] ?? shared?.[2] ?? '', ...Object.keys(NICKNAMES).filter((n) => NICKNAMES[n] === c.team.name)].filter(Boolean)
}

export const clubsOf = (matches: Match[]): Club[] => [
  ...new Map(matches.flatMap((m) => [m.home, m.away].map((team) => { const key = clubKey(m.league, team); return [key, { key, league: m.league, team }] as const }))).values(),
]
export const peopleOf = (names: Names | null): Person[] =>
  Object.entries(names?.teams ?? {}).flatMap(([club, squad]) => squad.map(([id, name]) => ({ id, name, club, words: plain(name).replace(/[.+$]/g, ' ').split(' ').filter((w) => w && !/^(jr|sr|ii|iii|iv)$/.test(w)) })))

export interface Found {
  /** The text with every team as @0, @1 and every player as #0, #1. */
  text: string
  /** What each @ can be: usually one club, two for "Spurs" or "Los Angeles". */
  clubs: Club[][]
  /** What each # can be: one player, or everybody with that surname. */
  people: Person[][]
}

/** Everyday and betting words that are also names ("Cash", "Young", "White"). They count only as "Cash to score". */
const DOING = /^(to|will|gets?|scores?|over|under|anytime|assists?|shots?|goals?|points?|rebounds?|threes|bookings?|booked|\d)/

export function find(text: string, clubs: Club[], people: Person[], common: (word: string) => boolean): Found {
  const found: Found = { text, clubs: [], people: [] }
  const person = (who: Person[]) => { found.people.push(who); return `#${found.people.length - 1}` }
  // 1. Players written in full.
  for (const p of people) {
    const full = p.words.join(' ')
    if (p.words.length > 1 && has(found.text, full)) {
      const same = people.filter((o) => o.words.join(' ') === full)
      found.text = ` ${found.text} `.replace(` ${full} `, ` ${person(same)} `).trim()
    }
  }
  // 2. Teams, the longest name first, so "Hull City" is never also "City".
  const by = new Map<string, Club[]>()
  for (const c of clubs) for (const a of new Set(aliases(c))) by.set(a, [...(by.get(a) ?? []), c])
  const club = (which: Club[]) => { found.clubs.push(which); return `@${found.clubs.length - 1}` }
  const longest = [...by.keys()].sort((a, b) => b.length - a.length)
  if (longest.length) {
    found.text = found.text.replace(new RegExp(`(?<![\\w@#.])(${longest.map((a) => a.replace(/[.+$]/g, '\\$&')).join('|')})(?![\\w])`, 'g'), (a) => club(by.get(a)!))
  }
  found.text = found.text.replace(ALONE, (w) => {
    const c = clubs.filter((x) => x.team.name === (w === 'city' ? 'Manchester City' : 'Manchester United'))
    return c.length ? club(c) : w
  })
  // 3. Players by surname, or by first name if nobody has it as a surname.
  const words = found.text.split(' ')
  const hits = new Map<Person, number[]>()
  const strong = new Set<Person>()
  words.forEach((word, i) => {
    const w = SAME_PERSON[word] ?? word
    if (/^[@#$\d+-]/.test(w) || w.length < 3) return
    for (const p of people) {
      const at = p.words.lastIndexOf(w)
      if (at < 0) continue
      const last = at > 0 || p.words.length === 1
      if (common(word) && !(last && DOING.test(words[i + 1] ?? ''))) continue
      hits.set(p, [...(hits.get(p) ?? []), i])
      // "Anthony" can be Anthony Edwards as much as Karl-Anthony Towns.
      if (at === p.words.length - 1) strong.add(p)
    }
  })
  // Each group of neighbouring words is one player, or people who share the name.
  const taken = new Set<number>()
  const spots = [...new Set([...hits.values()].flat())].sort((a, b) => a - b)
  const groups: number[][] = []
  for (const i of spots) {
    const last = groups.at(-1)
    if (last && last.at(-1) === i - 1 && [...hits.values()].some((at) => at.includes(i) && at.includes(i - 1))) last.push(i)
    else groups.push([i])
  }
  const marks = new Map<number, string>()
  for (const group of groups) {
    let who = [...hits].filter(([, at]) => at.some((i) => group.includes(i)))
    const most = Math.max(...who.map(([, at]) => at.filter((i) => group.includes(i)).length))
    who = who.filter(([, at]) => at.filter((i) => group.includes(i)).length === most)
    // A surname counts before a first name, but only within one sport.
    const league = (p: Person) => p.club.split(':')[0], sure = new Set(who.flatMap(([p]) => (strong.has(p) ? [league(p)] : [])))
    who = who.filter(([p]) => strong.has(p) || !sure.has(league(p)))
    let list = who.map(([p]) => p)
    // "Mo Salah": a short form of the first name in front of the surname.
    const before = words[group[0] - 1] ?? ''
    const short = before.length > 1 && /^[a-z]+$/.test(before) && !common(before) ? list.filter((p) => p.words[0].startsWith(before.slice(0, 3))) : []
    if (short.length) { list = short; taken.add(group[0] - 1) }
    marks.set(group[0], person(list))
    group.slice(1).forEach((i) => taken.add(i))
  }
  found.text = words.map((w, i) => (taken.has(i) ? '' : (marks.get(i) ?? w))).filter(Boolean).join(' ')
  return found
}
