// Turns "10 on Arsenal to win" into one real bet to check. It only reads plain
// commands: it never chooses a bet for anyone and never places one. When it
// isn't sure it asks, and it never quietly swaps in a different bet.
import { isFootball, isTwoWay, SPORT } from './liveRules'
import { phaseOf, stateOf, type Bet, type BetState, type Match, type Names } from './bets'
import { outcomeOf, type Market } from './chain'
import { displayQuestion } from './groups'
import { titleOf } from './held'
import { clubKey, clubsOf, find, peopleOf, type Club, type Person } from './who'
import { figures, has, lineIn, near, plain, whenIn, type Line, type Unit } from './words'

export type Choice =
  | { kind: 'match'; match: Match; bet: Bet; yes: boolean; title: string }
  | { kind: 'market'; market: Market; yes: boolean; title: string }
/** Pressing an option either names the bet, or says the command again in full. */
export type Option = { label: string; next: Choice } | { label: string; say: string }
export type Answer = { bet: Choice; amount: string | null } | { ask: string; options: Option[]; amount: string | null }

export interface Known { matches: Match[]; names: Names | null; markets: Market[]; now: number }
/** The match list has only who wins. Everything else is asked for when it is needed. */
export interface Load {
  match(id: string): Promise<Match>
  players(id: string): Promise<Bet[]>
  /** One bet's own price. During play the listed one can be minutes old. */
  price(id: string, pick: string): Promise<Bet['price']>
}

export const WHICH = 'Which bet do you mean? Name a team or a player and what they should do, for example “10 on Arsenal to win”.'
const YES_OR_NO = 'Do you mean Yes or No? Say it plainly, for example “10 on Arsenal to win” or “10 on Arsenal not to win”.'
const ONE = 'One bet at a time. Type the first one, then the next.'
const ONE_NUMBER = 'There is more than one number in that bet. Type one at a time, for example “over 2.5 goals”.'
const ONE_PRICE = 'A bet has one price in it, for example “bitcoin above 45000”.'
const NO_IFS = 'A bet is set up now, so it can’t wait for something else. Type it without the “if”.'
const NOT_OFFERED = 'That bet isn’t offered. For a match you can bet on who wins, goals, corners, the first half or the winning margin.'
const NOT_FOR_PLAYERS = 'That bet isn’t offered. For a footballer you can bet on goals, assists, shots on target and bookings. For a basketball player: points, rebounds, assists and three-pointers.'
const UP_TO = 6

/** Words that carry no bet of their own. Anything else that is left over is not quietly ignored. */
const FILLER = new Set(('a an the i id im ill we you u me my it its that this them they their he she his her him please pls hey hi hello can could would will want wanna like need gimme give get got let make do does did is are be being am was has have having if so just ' +
  'put place wager stake stick chuck throw lay drop whack bung bet bets betting back backing buy set up on in at to for of with from by as and or but then than now again also only only one ones some worth each all total overall ' +
  'think reckon say guess hope believe feel fancy see going gonna go finish finishes finishing end ends ending happen happens game games match matches fixture play plays playing team teams side sides club player players ' +
  'yes no not never wont dont doesnt cant cannot isnt fail fails failed failing unable doubt unlikely find finds pick picks take takes against v win wins winning winner won victory beat beats lose loses losing lost loss beaten draw draws tie ties level stalemate undefeated lead leads leading ahead half time full halftime ft ht first 1st ' +
  'score scores scoring scored scorer goal goals goalscorer anytime net nets bag bags bagging bagged sheet scoresheet corner corners card cards booked booking book yellow point points pts rebound rebounds rebs boards assist assists assisting threes 3s shot shots target ' +
  'over under more less fewer least most above below both either plus exactly out away home next coming upcoming tonight today tomorrow price prices odds chance chances cost costs likely how much what whats premier league epl nba football soccer basketball year month week day early late still really definitely surely probably about around there here when between right now without way').split(' '))
const isCommon = (w: string) => FILLER.has(w) || /^(cash|sell|balance|money|help|open|show|young|love|white|black|green|brown|king|queen|cook|wood|hill|hall|ball|mark|small|day|wolf|fox|pope|prince|cancel|change|changed|mind|add|send|friend|rich|double|low|high|best|good|great)$/.test(w)

const RESULT = /\bbeats?\b|\bwins?\b|\bwinning\b|\bwinner\b|\bwon\b|\bvictory\b|\blos(?:e|es|ing|t|s)\b|\bbeaten\b/
/** Before "against", these say what is being bet on: "a draw against Leeds". */
const BET_WORD = /^(win\w*|won|victory|beat\w*|los\w+|draws?|ties?|level|leads?|leading|ahead|scor\w*|goals?|points?|corners?|play\w*|games?|match\w*|fixture)$/
const LOSE = /\b(lose|loses|losing|lost|loss|beaten)\b/
const DRAW = /\b(draws?|ties?|level|stalemate)\b/
/** "Villa or draw" and "10 on Villa and 10 on the draw", but not "Villa and Leeds to draw". */
const DRAW_TOO = /\b(?:or|and) (?:(?:\d+|on|a|an|the|for|bet|it|to) )*(?:draws?|tie|level)\b|\b(?:draws?|tie) (?:or|and)\b/
const LEAD = /\b(leads?|leading|ahead)\b/
const HALF = /\b(half ?time|ht|first half|1st half)\b/
const NO = /\b(no|not|wont|dont|doesnt|cant|cannot|isnt|never|fail(?:s|ed|ing)?|unable|doubt|unlikely|fade|fading)\b/g
/** Wording that turns a bet around in ways that are easy to read wrong, so the person is asked. */
const MURKY = /\b(opposite|lie|false|wrong|without (?!asking|waiting|checking)|except|unless|neither|nor|hardly|barely|(any|every)(one|body|thing) but)\b|\blay(ing)? (?!((a|an|down|some|my|money) )*\$?\d|((down|some|my) )*money\b)/
const FUTURES = /\b(leagues?|title|cup|champions?|championship|season|relegat\w*|top (?:\d|half)|finals?|playoffs?|mvp|golden)\b/
/** "10 on Villa if Watkins starts". "See if Villa can win" is not a condition. */
const IF = /(?<!\b(?:see|check|wonder|wondering|know|ask) )\bif (?!possible|you|u |thats? )|\bas long as\b|\bprovided\b|\bonly when\b/
const THAN = '(?:over|under|above|below|at least|at most|more than|less than|fewer than|by)'
/** "2 or 3", "20 to 30", "over 2.5 and under 3.5": two numbers for one bet. The second is never the money. */
const RANGE = new RegExp(`(?<![\\w.@#$-])[+-]?\\d+(?:\\.\\d+)?\\+? (?:or|to|and|and to|until|but) (?:${THAN} )?(?:no )?(?:${THAN} )?[+-]?\\d`)
/** Bets nobody prices for us, so they are refused instead of read as something close. */
const ELSE = /\b(first (goal\w*|scorer|to score|basket)|last (goal\w*|scorer|to score)|(score|scores|scoring) (first|last)|clean sheet|handicap|exactly|correct score|penalty|penalties|red( card)?|sent off|own goal|draw no bet|double chance|win or draw|draw or win|header|offsides?|free kick|to nil|accumulator|acca|parlay|treble|(second|2nd|third|3rd|fourth|4th) (half|quarter)|(first|1st) quarter|(both|each|either) hal(f|ves)|conced\w*|quarters?|q[1-4]|overtime|extra time|women|ladies|u ?(?:18|21|23)|under (?:18|21|23)s?|(double|triple) double|blocks?|steals?|turnovers?|most|possession|fouls?|saves?|passes|tackles?|subs?|substitut\w+)\b|(?<![\w.])\d+ ?- ?\d+(?!\w)|(?<![\w.@#$+-])\d (\d|nil)(?![\w.])/

const NOUN: Record<Unit, string> = { goals: 'goals', corners: 'corners', points: 'points', rebounds: 'rebounds', assists: 'assists', threes: 'three-pointers', shots: 'shots on target', cards: 'cards' }

/** One wording for things people say in many ways. */
const same = (s: string) => s
  .replace(/\b(\d+|one|two|three|four) and a half\b/g, (_, n) => `${({ one: 1, two: 2, three: 3, four: 4 } as Record<string, number>)[n] ?? n}.5`)
  .replace(/\bo(?=\d+\.5\b)/g, 'over ').replace(/\bu(?=\d+\.5\b)/g, 'under ').replace(/(\d)(?=(?:goals?|corners?|points|pts|shots?|tusd)\b)/g, '$1 ').replace(/\b(versus|vs)\b/g, 'v').replace(/\b(do|does|will|can|is) not\b/g, (_, w) => ({ do: 'dont', does: 'doesnt', will: 'wont', can: 'cant', is: 'isnt' })[w as 'do'])
  .replace(/\b(avoid(s|ing)? (defeat|losing|a loss)|unbeaten|(wont|dont|doesnt|cant|not)( to)? (lose|losing|get beaten|be beaten))\b/g, 'undefeated')
  .replace(/\b(win|wins|winning|won|victory) (against|over)(?= [a-z])\b/g, 'beat').replace(/\b(play|plays|playing) against\b/g, 'v')
  .replace(/\b(smash|thrash|batter|hammer|upset|destroy|crush|defeat(?=s? [a-z]))(es|s|ed|ing)?\b|\bsee off\b|\bbeating\b|\btaking down\b/g, 'beat')
  .replace(/\b(nick|edge|sneak|pinch|clinch)(s|es)? it\b/g, 'win').replace(/\bat the (break|interval)\b/g, 'at half time')
  .replace(/\b(to )?cover(s|ing)? (the )?(?=[+-]\d)/g, '').replace(/\bminus (?=\d)/g, '-').replace(/\bplus (?=\d+\.5)/g, '+').replace(/\b(more|fewer|less) (goals|corners|points) than (\d+(?:\.\d+)?)/g, '$1 than $3 $2')
  .replace(/\b(btts|gg)\b/g, 'both teams to score')
  .replace(/\b(nobody|no one|noone|neither( team| side)?)( to| will)? scor\w+|(?<![\d.$] ?)\b(no|0|zero) goals?\b|\bgoalless( draw)?|\bnil nil\b|(?<=\bto )score (0|zero|nil|nothing|none)(?![\w.])/g, 'under 0.5 goals')
  .replace(/\b(a )?hat ?tricks?\b/g, '3 goals').replace(/\b(a )?brace\b|(?<=\bscor\w+ )twice\b/g, '2 goals')
  // "Score 2" is a count. "Score 1" is one only when an amount follows.
  .replace(/\b(scor(?:e|es|ing)) ([2-4]|1(?=.*\d))(?![\w.]| (?:goals?|points?|or|tusd|usd|bucks|quid|dollars?)\b)/g, '$1 $2 goals')

/**
 * "10 against Arsenal" and "bet against Saka scoring" want it not to happen.
 * In "Saka to score against Palace" the word only names the other team.
 */
function opposed(text: string): boolean {
  const before = /^(.*?)\bagainst\b/.exec(text)?.[1]
  return before !== undefined && before.split(' ').every((w) => !w || /^\$?[\d.]+$/.test(w) || (FILLER.has(w) && !BET_WORD.test(w)))
}

/** What a match must have for this wish: one short bet name and a side, or why it can't. */
type Wish = { pick: string; yes: boolean } | { problem: string }
interface Read { answer: Answer; unknown: string[] }

// ---------- wording ----------

const label = (title: string, m: Match, now: number) =>
  `${title}, ${phaseOf(m, now) === 'live' ? 'live now' : new Date(m.kickoff * 1000).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' })}`

export function choose(match: Match, bet: Bet, yes: boolean): Choice {
  return { kind: 'match', match, bet, yes, title: titleOf(bet.question, match, bet.pick, yes) }
}
const chooseMarket = (market: Market, yes: boolean): Choice => ({ kind: 'market', market, yes, title: `${yes ? '' : 'No: '}${displayQuestion(market).replace(/\?$/, '')}` })

const CLOSED: Record<Exclude<BetState, 'open' | 'updating'>, string> = {
  paused: 'That bet is paused for a moment. Try again soon.',
  unpriced: 'There’s no price for that bet right now.',
  unreadable: 'Prices can’t be read right now. Try again in a moment.',
  closed: 'The match has started, so this bet is closed.',
  closing: 'Bets close for the last 5 minutes of a basketball game.',
  waiting: 'That match is over.', off: 'That match was called off.', Yes: 'That bet is already decided.', No: 'That bet is already decided.', Void: 'That bet was refunded.',
}
/** Why it can't be bought now, or null when it can. */
function shut(m: Match, b: Bet, now: number): string | null {
  const state = stateOf(m, b, now, now)
  return state === 'open' || state === 'updating' ? null : CLOSED[state]
}

// ---------- reading ----------

export async function ask(text: string, known: Known, load: Load): Promise<Answer> {
  const first = await read(text, known, load)
  if (!first.unknown.length) return first.answer
  // Something in the command was not understood, so the person says if the bet is right.
  const second = await Promise.all(respell(text, first.unknown, known).map((t) => read(t, known, load)))
  const bets = second.flatMap((r) => ('bet' in r.answer ? [r.answer] : []))
  if (!bets.length && 'bet' in first.answer) bets.push(first.answer)
  if (bets.length) return { ask: 'Did you mean this?', options: bets.map(({ bet }) => ({ label: bet.title, next: bet })), amount: bets[0].amount }
  return [first, ...second].map((r) => r.answer).find((x) => 'ask' in x && x.options.length) ?? first.answer
}

/** The command with its unknown words spelled like the names they are one letter away from. */
function respell(text: string, unknown: string[], { matches, names, markets }: Known): string[] {
  const real = [...clubsOf(matches).flatMap((c) => plain(c.team.name).split(' ')), ...peopleOf(names).flatMap((p) => p.words), ...markets.filter((m) => !m.group).flatMap((m) => plain(m.question).split(' ')), 'bitcoin', 'ethereum']
  const right = [...new Set(real)].filter((w) => w.length > 4 && !isCommon(w))
  let texts = [plain(text)]
  for (const w of new Set(unknown)) {
    const hits = w.length > 4 ? right.filter((name) => near(w, name)) : []
    if (hits.length) texts = texts.flatMap((t) => hits.map((name) => ` ${t} `.replace(` ${w} `, ` ${name} `).trim())).slice(0, 4)
  }
  return texts[0] === plain(text) ? [] : texts
}

async function read(text: string, known: Known, load: Load): Promise<Read> {
  const { now } = known
  // A share of the balance is not an amount, so it asks how much.
  const raw = same(figures(plain(text.replace(/\d+(?:\.\d+)? ?(?:%|percent\b|per cent\b)/gi, ' '))))
  if (/\bdont (put|bet|place|buy|set|back)\b/.test(raw)) return { answer: { ask: 'Okay, nothing is set up.', options: [], amount: null }, unknown: [] }

  // Money somebody named as money is never a goals line or a date.
  const cash = /(?<!\b(?:above|below|over|under|than|at|hits?|reach|reaches) )(?:\$(\d+(?:\.\d+)?)(?: ?(?:tusd|usdt?|dollars?))?|(?<![\w.$-])(\d+(?:\.\d+)?) ?(?:tusd|usdt?|bucks|quid|dollars?|pounds?|euros?))(?![\w.])/.exec(raw)
  const spoken = (cash ? raw.replace(cash[0], ' ') : raw).replace(/\$/g, '').replace(/\s+/g, ' ').trim()

  const futures = FUTURES.test(spoken.replace(/\b(in|of) the (premier )?league\b/g, ' '))
  // "Peter Obi" is somebody a market is about, not the basketball player Obi Toppin.
  const named = known.markets.some((m) => !m.group && [...m.question.matchAll(/\b(?=([A-Z][a-z]+ [A-Z][a-z]+)\b)/g)].some(([, pair]) => !/^(Will|Premier) /.test(pair) && has(spoken, plain(pair))))
  // "Jan 2" is a day, not a player called Jan.
  const day = whenIn(spoken, now)?.text ?? ''
  const found = futures || named ? { text: spoken, clubs: [], people: [] } : find(spoken, clubsOf(known.matches), peopleOf(known.names), (w) => isCommon(w) || has(day, w))
  if (!found.people.length) {
    // "Everton over Sunderland" is a win. "Villa over Leeds 2.5" is not.
    if (!/\d\.5/.test(found.text)) found.text = found.text.replace(/(@\d+) over (the )?(?=@\d)/, '$1 beat ')
    // "Villa to score" is one goal or more.
    found.text = found.text.replace(/(@\d+ (?:(?:to|will|not|wont|dont|doesnt|cant|never|fails?|failing|unable) )*)scor(?:e|es|ing)(?! (?:[1-9](?![\d.])|\d+(?:\+| or| goals?)|first|last|over|under|more|less|fewer|at least|at most|no|exactly|a|the|any|goals?|in|from|with|twice|by|before|after|again|early|late)\b)/, '$1have over 0.5 goals')
  }
  let rest = found.text
  const drop = (part: string | undefined) => { if (part) rest = ` ${rest} `.replace(part, ' ').replace(/\s+/g, ' ').trim() }

  const when = whenIn(rest, now)
  drop(when?.text)
  const range = RANGE.test(rest)
  const by = /\bby (at least |over |more than )?(\d+(?:\.\d+)?)(?:\+| or more| plus)?(?: clear)?(?: goals?| points?| pts)?(?![\w.])/.exec(rest)
  drop(by?.[0])
  const spread = by ? null : /@(\d+) ([+-])(\d+(?:\.\d+)?)(?![\w.])/.exec(rest)
  if (spread) rest = rest.replace(spread[0], `@${spread[1]}`)
  const line = lineIn(rest)
  // A big whole number without a unit is a price level, "bitcoin above 45000".
  const usable = line && (line.unit || line.line % 1 === 0.5) && (line.unit || line.line < 400) && (found.clubs.length || found.people.length || line.unit) ? line : null
  // "Villa over 1.5 goals and Leeds 1" has a number for the other team too.
  const other = !!usable && /^ (and|but) @\d+ \d/.test(rest.slice(rest.indexOf(usable.text) + usable.text.length))
  drop(usable?.text)
  const second = (usable || by || spread) && (range || other || lineIn(rest))

  const numbers = rest.match(/(?<![\w.@#$-])\d+(?:\.\d+)?(?![\w.])/g) ?? []
  const amount = cash ? (cash[1] ?? cash[2]) : numbers.length === 1 ? numbers[0] : null
  const left = rest.split(' ').filter((w) => w && !/^[@#]\d+$/.test(w) && !FILLER.has(w) && !/^[\d.+-]+$/.test(w))
  const unknown = cash && numbers.length ? [...left, ...numbers] : left

  const say = (q: string, options: Option[] = []): Read => ({ answer: { ask: q, options, amount }, unknown })
  const set = (bet: Choice): Read => ({ answer: { bet, amount }, unknown })
  const lose = LOSE.test(rest), nos = rest.match(NO)?.length ?? 0
  const about = { ...found, rest, when, by, spread, line: usable, lose }

  if (found.people.length || found.clubs.length || usable || /\bboth\b.*\bscor/.test(rest)) {
    if (ELSE.test(rest)) return say(found.people.length ? NOT_FOR_PLAYERS : NOT_OFFERED)
    if (second) return say(RESULT.test(rest) && !range ? ONE : ONE_NUMBER)
    const mix = DRAW_TOO.exec(rest)
    if (mix) return say(/\bor\b/.test(mix[0]) ? NOT_OFFERED : ONE)
    if (IF.test(spoken)) return say(NO_IFS)
    const against = opposed(rest) ? 1 : 0
    if (nos + against > 1 || MURKY.test(spoken)) return say(YES_OR_NO)
    const r: Reader = { ...about, said: nos + against === 0, known, load, say, set, unknown }
    return found.people.length ? player(r) : match(r)
  }
  return market(spoken, known, cash ? (cash[1] ?? cash[2]) : null)
}

interface Reader {
  text: string; clubs: Club[][]; people: Person[][]; rest: string
  when: ReturnType<typeof whenIn>; by: RegExpExecArray | null; spread: RegExpExecArray | null; line: Line | null
  lose: boolean; said: boolean; known: Known; load: Load; unknown: string[]
  say(q: string, options?: Option[]): Read
  set(bet: Choice): Read
}

const playsIn = (m: Match, c: Club | string) => { const key = typeof c === 'string' ? c : c.key; return clubKey(m.league, m.home) === key || clubKey(m.league, m.away) === key }
const coming = ({ matches, now }: Known) => matches.filter((m) => phaseOf(m, now) !== 'finished').sort((a, b) => a.kickoff - b.kickoff)
const onDay = (m: Match, when: Reader['when']) => !when || (m.kickoff * 1000 >= when.from && m.kickoff * 1000 < when.to)

/** The two offered bets of the same kind on either side of a line nobody offers. */
function nearest(bets: Bet[], pick: string): Bet[] {
  const [, kind, line] = /^(.*-)([\d.]+)$/.exec(pick) ?? []
  if (!kind) return []
  const lines = bets.filter((b) => b.pick.startsWith(kind) && /^[\d.]+$/.test(b.pick.slice(kind.length))).map((b) => ({ b, n: Number(b.pick.slice(kind.length)) }))
  const under = lines.filter((x) => x.n < Number(line)).sort((a, b) => b.n - a.n)[0], over = lines.filter((x) => x.n > Number(line)).sort((a, b) => a.n - b.n)[0]
  return [under, over].flatMap((x) => (x ? [x.b] : []))
}

// ---------- players ----------

function statIn(rest: string, line: Line | null): Unit | null | 'many' {
  const words = rest.replace(/\bshots? on goal\b/g, 'shot').replace(/\bfind the net\b/g, 'score')
  const said = new Set<Unit>(line?.unit ? [line.unit] : [])
  const add = (re: RegExp, unit: Unit) => { if (re.test(words)) said.add(unit) }
  add(/\bshots?\b/, 'shots'); add(/\bassist\w*/, 'assists'); add(/\bbook(ed|ings?)?\b|\bcards?\b|\byellow\b/, 'cards')
  add(/\brebound\w*|\brebs?\b|\bboards\b/, 'rebounds'); add(/\bthrees\b|\b3s\b|\b3 pointers?\b/, 'threes'); add(/\bpoints?\b|\bpts\b/, 'points')
  // "To score 2 goals" and "to score 30 points" each name one thing.
  if (!said.has('points') && !said.has('threes')) add(/\bscor\w*|\bgoals?\b|\banytime\b|\bnets?\b|\bbag(s|ging|ged)?\b|\bscoresheet\b/, 'goals')
  return said.size > 1 ? 'many' : ([...said][0] ?? null)
}

async function player(r: Reader): Promise<Read> {
  const { known, rest, line, say } = r
  let stat = statIn(rest, line)
  if (stat === 'many' || (RESULT.test(rest) && stat) || /\bboth\b/.test(rest) || r.by || r.spread) return say(ONE)
  const EPL: Unit[] = ['goals', 'shots', 'cards'], NBA: Unit[] = ['points', 'rebounds', 'threes']
  const everyone = [...new Set(r.people.flat())]
  const inLeague = everyone.filter((p) => (EPL.includes(stat as Unit) ? p.club.startsWith('EPL') : NBA.includes(stat as Unit) ? p.club.startsWith('NBA') : true))
  let who = inLeague.length ? inLeague : everyone
  // Two different names: which of them is the bet about?
  const named = r.clubs.map((c) => c.map((x) => x.key))
  const mates = who.filter((p) => named.some((keys) => keys.includes(p.club)))
  if (mates.length) who = mates
  const upcoming = coming(known)
  const nextOf = (p: Person) => {
    const others = named.filter((keys) => !keys.includes(p.club))
    const list = upcoming.filter((m) => playsIn(m, p.club) && others.every((keys) => keys.some((k) => playsIn(m, k))))
    return { any: list[0] ?? null, day: list.find((m) => onDay(m, r.when)) ?? null }
  }
  const playing = who.filter((p) => nextOf(p).any)
  if (!playing.length) return say(who.length > 1 || named.length ? 'No player with that name plays in that match.' : `${who[0].name} has no match in the coming days.`)
  who = playing
  // "Can you cook rice" names Declan Rice only by accident.
  if (!stat && (who.length > UP_TO || r.unknown.length)) return say(WHICH)
  if (who.length > 1) {
    if (who.length > UP_TO) return say('Several players have that name. Type the first name too.')
    return say('Which player?', who.map((p) => ({ label: `${p.name}, ${clubsOf(known.matches).find((c) => c.key === p.club)?.team.short ?? ''}`, say: inFull(r, p) })))
  }
  const [p] = who
  const nba = p.club.startsWith('NBA')
  if (nba && stat === 'goals') stat = 'points'
  if (!stat) {
    const things = nba ? (['points', 'rebounds', 'assists', 'threes'] as const) : (['goals', 'assists', 'shots', 'cards'] as const)
    const does: Partial<Record<Unit, string>> = nba ? {} : { goals: 'to score', assists: 'to have an assist', shots: 'to have a shot on target', cards: 'to be booked' }
    return say(`What should ${p.name} do?`, things.map((t) => ({ label: `${p.name} ${does[t] ?? NOUN[t]}`, say: `${inFull(r, p)} ${does[t] ?? NOUN[t]}` })))
  }
  if (stat === 'corners' || (nba ? EPL : NBA).includes(stat)) return say(NOT_FOR_PLAYERS)

  const { any, day } = nextOf(p)
  if (!day) return say(`${p.name} has no match on that day.`, [{ label: `${any!.home.short} v ${any!.away.short}, the next one`, say: inFull({ ...r, when: null }, p) }])
  const bets = await r.load.players(day.id)
  const kind = `player-${p.id}-${stat}-`
  const offered = bets.filter((b) => b.pick.startsWith(kind))
  if (!offered.length) return say(`No bookmaker has a price for ${p.name} on that yet.`)
  const yes = line ? r.said === line.over : r.said
  const options = (list: Bet[], sides: boolean[]) => list.flatMap((b) => (shut(day, b, known.now) ? [] : sides.map((y) => ({ label: choose(day, b, y).title, next: choose(day, b, y) }))))
  // Basketball always needs a number, and there is one real line per player.
  if (nba && !line) return say('Over or under?', options(offered, [true, false]))
  const pick = `${kind}${line?.line ?? 0.5}`
  const bet = offered.find((b) => b.pick === pick)
  if (!bet) {
    const close = options(nearest(offered, pick), [yes])
    return say(close.length ? 'No bookmaker has a price for that number. The nearest:' : `No bookmaker has a price for ${p.name} on that yet.`, close)
  }
  const why = shut(day, bet, known.now)
  return why ? say(why) : r.set(choose(day, bet, yes))
}

/** The command again with one player's full name, for "Which player?". */
function inFull(r: Reader, p: Person): string {
  const [first, ...others] = r.people.flatMap((list, i) => (list.includes(p) ? [i] : [])).concat(r.people.map((_, i) => i))
  let text = r.text.replace(`#${first}`, p.words.join(' '))
  for (const i of others) text = text.replace(new RegExp(`( (and|or))? ?#${i}\\b`), '')
  text = text.replace(/@(\d+)/g, (_, i) => plain(r.clubs[Number(i)][0].team.name))
  if (r.when === null) text = text.replace(whenIn(text, r.known.now)?.text ?? '\0', '')
  const a = r.say('').answer.amount
  return `${text.replace(/\s+/g, ' ').trim()}${a && !has(text, a) ? ` ${a} tusd` : ''}`
}

// ---------- matches ----------

/**
 * Is a line about one team? "Villa to score 2" and "Villa over 1.5 goals v
 * Leeds" are; "over 1.5 goals in the Villa game" and "Villa Leeds over 1.5" are not.
 * Answers with that team's number in the text, "unclear", or null for the whole match.
 */
function ownLine({ text, clubs, line }: Reader): number | 'unclear' | null {
  if (!line) return null
  const at = text.indexOf(line.text), before = text.slice(0, at), after = text.slice(at + line.text.length)
  const m = /@(\d+)((?: (?:to|will|not|wont|scor\w+|get|have|win))*) $/.exec(before)
  if (clubs.length > 1) {
    // One team before the line and the other after it, whatever the words between.
    const named = before.match(/@\d+/g) ?? []
    return named.length === 1 && /^ (v|against|at|away|over)\b/.test(after) ? Number(named[0].slice(1)) : null
  }
  if (!m) return null
  return m[2] ? Number(m[1]) : line.bare ? null : 'unclear'
}

async function match(r: Reader): Promise<Read> {
  const { known, rest, line, say } = r
  const both = /\bboth\b.*\bscor/.test(rest), half = HALF.test(`${rest} ${line?.text ?? ''}`), draw = DRAW.test(rest), safe = /\bundefeated\b/.test(rest)
  const lead = LEAD.test(rest) || RESULT.test(rest)
  const kinds = [!!line, both, draw, safe, !!(r.by || r.spread) || RESULT.test(rest)].filter(Boolean).length
  if (kinds > 1 || (half && /\bfull time\b|\bft\b/.test(rest))) return say(ONE)

  // Which match: two named teams must meet; one team may have several matches.
  let clubs = r.clubs
  if (line?.unit === 'points') clubs = clubs.map((c) => (c.length > 1 && c.some((x) => isTwoWay(x.league)) ? c.filter((x) => isTwoWay(x.league)) : c))
  else if (line || both || draw || half) clubs = clubs.map((c) => (c.length > 1 && c.some((x) => isFootball(x.league)) ? c.filter((x) => isFootball(x.league)) : c))
  const upcoming = coming(known)
  const meet = upcoming.filter((m) => clubs.every((c) => c.some((x) => playsIn(m, x))) && [m.home, m.away].every((t) => clubs.some((c) => c.some((x) => x.key === clubKey(m.league, t)))))
  const twice = clubs.length > 1 && new Set(clubs.map((c) => c.map((x) => x.key).join())).size === 1
  const joined = /@\d+ (v|at|against|away at|away to|home to)( the)? @\d+|\bbeat( the)? @\d+/.test(rest)
  if (clubs.length > 1 && !twice && !meet.length) return say(joined || !/\b(or|and|each)\b/.test(rest) ? 'Those teams don’t play each other in the coming days. Name one team.' : ONE)
  // "Norwich to beat Arsenal": the team that was understood is not the one being backed.
  if (clubs.length === 1 && r.unknown.length && /\b(v|beat|beats)\b/.test(rest)) return say(WHICH)
  if (clubs.length === 1 && /(^|[^@\d]) ?(?:to )?beats?( the)? @0/.test(rest) && !/@0.*\bbeats?\b/.test(rest)) return say('Which team should win? Name it first, for example “10 on Arsenal to beat Fulham”.')

  let list = meet.length ? meet : upcoming.filter((m) => clubs.some((c) => c.some((x) => playsIn(m, x))))
  if (!clubs.length) return say('Which match? Add a team, for example “over 2.5 goals in the Arsenal game”.')
  if (!list.length) return say(`${clubs[0][0].team.short} ${clubs[0].length > 1 ? 'have' : 'has'} no match in the coming days.`)
  let which = 'Which match?'
  if (r.when) {
    const then = list.filter((m) => onDay(m, r.when))
    if (then.length) list = then
    else which = 'No match on that day. Which one do you mean?'
  } else if (/\bnext\b/.test(rest) && clubs[0].length === 1) list = list.slice(0, 1)

  const sideOf = (m: Match, i: number) => (clubs[i].some((c) => c.key === clubKey(m.league, m.home)) ? ('home' as const) : ('away' as const))
  // Which team: null when two are named and nothing says which one is backed.
  const teamOf = (m: Match): 'home' | 'away' | null => {
    const sides = [...rest.matchAll(/@(\d+)/g)].map((x) => ({ at: x.index, side: sideOf(m, Number(x[1])) }))
    const seen = new Set(sides.map((x) => x.side))
    if (seen.size === 1) return sides[0].side
    const won = /\b(?:win|victory) for (?:the )?@(\d+)/.exec(rest)
    if (won) return sides.find((x) => x.at === won.index + won[0].lastIndexOf('@'))!.side
    if (r.spread) return sideOf(m, Number(r.spread[1]))
    // "Knicks by 5 against Spurs": the team right before the number.
    const near = r.by && !RESULT.test(rest) && /@(\d+)(?: to win| win| wins)? $/.exec(r.text.slice(0, r.text.indexOf(r.by[0])))
    if (near) return sideOf(m, Number(near[1]))
    const more = sides.filter((x) => x.side === 'home').length * 2 - sides.length
    if (more) return more > 0 ? 'home' : 'away'
    const verb = /\b(beats?|wins?|winning|won|los(?:e|es|ing|t)|beaten|undefeated|leads?|leading|ahead)\b/.exec(rest)
    const before = sides.filter((x) => verb && x.at < verb.index)
    if (new Set(before.map((x) => x.side)).size === 1) return before[0].side
    if (!verb && /\b(on|back|backing|take|against)( the)? @\d+( away| home)?( to| at| against)( the)? @\d+/.test(rest)) return sides[0].side
    return null
  }
  const flip = (side: 'home' | 'away') => (side === 'home' ? 'away' : 'home')
  const wins = (m: Match, side: 'home' | 'away', yes: boolean): Wish => (isTwoWay(m.league) ? { pick: 'home', yes: (side === 'home') === yes } : { pick: side, yes })

  const football = 'That bet is only offered for football.'
  const wish = (m: Match): Wish | null => {
    const nba = isTwoWay(m.league), offered = `For ${SPORT[m.league]} you can bet on who wins, by how much, and the total points.`
    if (both) return nba ? { problem: football } : { pick: 'both-score', yes: r.said }
    if (line) {
      const unit = line.unit ?? (nba ? 'points' : 'goals')
      if (unit !== 'points' && nba) return { problem: offered }
      if (!['goals', 'corners', 'points'].includes(unit) || (unit === 'points' && !nba)) return { problem: NOT_OFFERED }
      const yes = r.said === line.over
      if (half) return unit === 'goals' ? { pick: `half-goals-${line.line}`, yes } : { problem: NOT_OFFERED }
      const own = ownLine(r)
      if (line.bare && own === null) return { problem: `Say “over” or “under”, for example “over ${line.line} ${unit}”.` }
      if (typeof own !== 'number') return { pick: `${unit}-${line.line}`, yes }
      return nba ? { problem: offered } : { pick: `${sideOf(m, own)}-${unit}-${line.line}`, yes }
    }
    if (draw) return nba ? { problem: m.league === 'NFL' ? 'There is no draw to bet on in the NFL. Name a team instead.' : 'A basketball match can’t end in a draw. Name a team instead.' } : half ? { problem: NOT_OFFERED } : { pick: 'draw', yes: r.said }
    const team = teamOf(m)
    if (!team) return null
    const side = r.lose ? flip(team) : team
    if (half) return nba || r.lose ? { problem: nba ? football : NOT_OFFERED } : { pick: `${side}-half`, yes: r.said }
    if (safe) return nba ? wins(m, team, r.said) : { pick: flip(team), yes: !r.said }
    if (r.by) {
      const n = Number(r.by[2]), min = n % 1 ? n : /over|more/.test(r.by[1] ?? '') ? n + 0.5 : n - 0.5
      return min < 1 ? wins(m, side, r.said) : { pick: `${side}-by-${min}`, yes: r.said }
    }
    if (r.spread) {
      const n = Number(r.spread[3])
      if (n % 1 !== 0.5) return { problem: 'Use a half, for example “-1.5”, so the bet can’t end level.' }
      // "-5.5" wins by 6 or more. "+5.5" means the other team doesn't.
      const plus = r.spread[2] === '+'
      if (n < 1) return plus && !nba ? { pick: flip(side), yes: !r.said } : wins(m, side, r.said)
      return { pick: `${plus ? flip(side) : side}-by-${n}`, yes: r.said !== plus }
    }
    return wins(m, side, r.said)
  }
  // "Arsenal over 2.5 goals" can mean Arsenal's goals or everybody's.
  if (line && !half && line.unit !== 'points' && ownLine(r) === 'unclear' && isFootball(clubs[0][0].league)) {
    const name = clubs[0][0].team.short, thing = `${line.over ? 'over' : 'under'} ${line.line} ${line.unit ?? 'goals'}`
    const more = `${r.when ? ` ${r.when.text}` : ''}${/\bnext\b/.test(rest) ? ' next game' : ''}`, a = say('').answer.amount
    const full = (text: string) => plain(`${r.said ? '' : 'not '}${text}${more}${a ? ` ${a} tusd` : ''}`)
    return say(`Only ${name}’s ${line.unit ?? 'goals'}, or both teams together?`, [
      { label: `${name} ${thing}`, say: full(`${name} to have ${thing}`) },
      { label: `Both teams: ${thing}`, say: full(`${thing} in the ${name} game`) },
    ])
  }
  if (/\b(scor\w*|goals?|corners?|cards?|points?|shots?|assist\w*|book\w*|over|under)\b/.test(rest) && !line && !both && !RESULT.test(rest) && !draw && !safe)
    return say('Add a number, for example “over 2.5 goals”, or name a player to score.')
  if (half && !line && !lead && !/\b(on|back|backing)\b/.test(rest)) return say(NOT_OFFERED)

  const wanted = list.map((m) => ({ m, w: wish(m) }))
  if (wanted.length === 1 && !wanted[0].w) {
    const { m } = wanted[0], w = (pick: string) => m.bets.find((b) => b.pick === pick)
    const all: Wish[] = [wins(m, 'home', r.said), ...(w('draw') ? [{ pick: 'draw', yes: r.said }] : []), wins(m, 'away', r.said)]
    const open = all.flatMap((x) => { const b = 'pick' in x ? w(x.pick) : null; return b && 'pick' in x && !shut(m, b, known.now) ? [choose(m, b, x.yes)] : [] })
    return open.length ? say('Which result?', open.map((next) => ({ label: next.title, next }))) : say(CLOSED.unpriced)
  }
  const looks = await Promise.all(wanted.flatMap(({ m, w }) => (w ? [look(m, w)] : [])))
  if (looks.length === 1 && which === 'Which match?') {
    const [x] = looks
    if (x.next) return r.set(x.next)
    return say(x.why, x.close)
  }
  const options = looks.flatMap((x) => (x.next ? [{ label: label(x.next.title, x.m, known.now), next: x.next }] : [])).slice(0, UP_TO)
  if (options.length) return say(which, options)
  const close = looks.flatMap((x) => x.close).slice(0, UP_TO)
  return say(looks[0]?.why ?? WHICH, close)

  async function look(m: Match, w: Wish): Promise<{ m: Match; next: Choice | null; why: string; close: Option[] }> {
    if ('problem' in w) return { m, next: null, why: w.problem, close: [] }
    // The list already has fresh prices for who wins.
    const full = /^(home|away|draw)$/.test(w.pick) ? m : await r.load.match(m.id)
    const bet = full.bets.find((b) => b.pick === w.pick)
    if (bet) { const why = shut(full, bet, known.now); return { m, next: why ? null : choose(full, bet, w.yes), why: why ?? '', close: [] } }
    if (full.pricesDown) return { m, next: null, why: CLOSED.unreadable, close: [] }
    const close = nearest(full.bets, w.pick).filter((b) => !shut(full, b, known.now)).map((b) => choose(full, b, w.yes)).map((next) => ({ label: label(next.title, full, known.now), next }))
    return { m, next: null, why: close.length ? 'That number isn’t offered. The nearest:' : CLOSED.unpriced, close }
  }
}

// ---------- markets people opened: crypto, politics, world ----------

const LONG: [RegExp, string][] = [[/\bbtc\b/g, 'bitcoin'], [/\beth\b/g, 'ethereum'], [/\blumens?\b/g, 'xlm']]
const long = (s: string) => LONG.reduce((t, [a, b]) => t.replace(a, b), s)
const SMALL_WORDS = /^(crash\w*|drop\w*|fall\w*|rise\w*|hit|hits|reach\w*|stay\w*|close\w*|bet\w*|miss\w*)$/

function market(spoken: string, { markets, now }: Known, cash: string | null): Read {
  const s = long(spoken)
  const words = [...new Set(s.split(' ').filter((w) => w.length > 2 && (!FILLER.has(w) || /^(premier|league)$/.test(w)) && !/^[\d.+-]+$/.test(w)))]
  const open = markets.filter((m) => !m.group && !outcomeOf(m) && Number(m.close_time) * 1000 > now)
  const scored = open.map((m) => {
    const q = long(plain(displayQuestion(m)))
    const names = long(plain(displayQuestion(m).split(' ').slice(1).filter((w) => /^[A-Z“"]/.test(w)).join(' ')))
    const hits = words.filter((w) => has(q, w))
    // One of the words must be a name or a long word, so "have" never picks a market.
    return { m, q, hits, n: hits.some((w) => w.length > 5 || has(names, w)) ? hits.length : 0 }
  }).filter((x) => x.n > 0)
  const best = Math.max(0, ...scored.map((x) => x.n))
  const top = scored.filter((x) => x.n === best)
  const nums = (s.replace(whenIn(s, now)?.text ?? '\0', ' ').match(/(?<![\w.$-])\d+(?:\.\d+)?(?![\w.])/g) ?? []).filter((n) => !/^20[23]\d$/.test(n))
  // A number that is one of the price levels names the market; it is not the money to spend.
  const levelOf = (m: Market) => Number(/\$([\d,]+(?:\.\d+)?)/.exec(m.question)?.[1].replace(/,/g, '') ?? NaN)
  const level = nums.find((n) => top.some((x) => levelOf(x.m) === Number(n)))
  const spend = nums.filter((n) => n !== level)
  const amount = cash ?? (spend.length === 1 ? spend[0] : null)
  const unknown = words.filter((w) => !top[0]?.hits.includes(w) && !SMALL_WORDS.test(w))
  const say = (q: string, options: Option[] = []): Read => ({ answer: { ask: q, options, amount }, unknown })
  if (!top.length) return say(WHICH)
  if (MURKY.test(s)) return say(YES_OR_NO)
  const dateless = s.replace(whenIn(s, now)?.text ?? '\0', ' ').replace(/\s+/g, ' ')
  if (/\bbetween \d/.test(s) || RANGE.test(dateless) || (s.match(/\b(under|below|over|above|(more|less|fewer) than|at (least|most))\b/g)?.length ?? 0) > 1) return say(ONE_PRICE)
  if (IF.test(s)) return say(NO_IFS)
  const down = /\b(under|below|less than|fewer than|at most)\b/.test(s), up = /\b(over|above|more than)\b/.test(s)
  const asked = /\b(?:under|below|less than|over|above|more than|at least|at most|hits?|reach(?:es)?) (\d+(?:\.\d+)?)/.exec(s)?.[1]
  // "Bitcoin above 47000" when nobody opened 47,000: show the real ones instead of picking.
  const missing = !!asked && !level && top.some((x) => !Number.isNaN(levelOf(x.m)))
  const nos = (s.match(NO)?.length ?? 0) + (/\bmiss(es|ing)?\b/.test(s) ? 1 : 0) + (opposed(s) ? 1 : 0) + (LOSE.test(s) ? 1 : 0)
  if (nos > 1) return say(YES_OR_NO)
  const yes = nos === 0
  const seen = new Set<string>()
  const options = top
    .filter((x) => !level || levelOf(x.m) === Number(level))
    .sort((a, b) => Number(a.m.close_time - b.m.close_time) || levelOf(a.m) - levelOf(b.m) || 0)
    .filter((x) => !seen.has(displayQuestion(x.m)) && seen.add(displayQuestion(x.m)))
    .map(({ m, q }) => {
      const other = (down && /\b(above|over|more than)\b/.test(q)) || (up && /\b(below|under)\b/.test(q))
      const next = chooseMarket(m, yes !== other)
      return { label: next.title, next }
    })
  if (options.length === 1 && !missing) return { answer: { bet: options[0].next, amount }, unknown }
  if (missing) {
    const by = (o: Option) => Math.abs(('next' in o && o.next.kind === 'market' ? levelOf(o.next.market) : 0) - Number(asked))
    return { answer: { ask: 'There’s no market at that price. The nearest:', options: options.sort((a, b) => by(a) - by(b)).slice(0, 3), amount: cash ?? (spend.filter((n) => n !== asked).length === 1 ? spend.find((n) => n !== asked)! : null) }, unknown: [] }
  }
  return say('Which one?', options.slice(0, UP_TO))
}
