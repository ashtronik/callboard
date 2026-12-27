// What the assistant can do with a typed command: set up a bet, give a price,
// open the sell form, tell a balance, open a page. It reads commands only. It
// never chooses a bet, and nothing here can place or sell one.
import { ask, WHICH, type Choice, type Load } from './ask'
import { chanceOf, ownPriced, phaseOf, type Match, type Names } from './bets'
import { priceYesBps, type Market } from './chain'
import { cents, toUnits, tusdDown } from './format'
import type { Owned } from './held'
import { clubKey, clubsOf, find, type Club } from './who'
import { figures, has, plain } from './words'

export type Act =
  | { kind: 'go'; to: string }
  | { kind: 'bet'; bet: Choice; amount: string | null }
  | { kind: 'price'; bet: Choice }
  /** The same command again, with the missing part filled in. */
  | { kind: 'say'; text: string }
  | { kind: 'signin' }
export interface Button { label: string; act: Act; main?: boolean }
export interface Reply { text: string; buttons?: Button[] }

/** Null means it could not be read. `owned` and `balance` are only read for `asksAboutHoldings`. */
export interface Known { matches: Match[] | null; names: Names | null; markets: Market[] | null; owned: Owned[] | null; now: number; signedIn: boolean; balance: bigint | null }

export const HELP = 'I can set up a bet, check a price, open the sell form for a bet you hold, tell you your balance, or open a page.'
const DOWN = 'Prices can’t be read right now. Try again in a moment.', BETS_DOWN = 'Your bets can’t be read right now. Try again in a moment.'
/** The contract takes no more than this on a match bet at once. */
export const MOST = 100
/** Nobody needs more letters than this for one bet. */
export const MAX_COMMAND = 200

const PAGES: [RegExp, string, string][] = [
  [/\bsports?\b|\bmatches\b|\bfixtures\b/, '/sports', 'Sports'], [/\bportfolio\b/, '/portfolio', 'Portfolio'],
  [/\bleaderboard\b|\brankings?\b|\bwho (is|s) (top|first|winning|best|leading)\b|\btop (traders?|players?|callers?)\b/, '/leaderboard', 'Leaderboard'], [/\baccount\b|\bwallets?\b|\bprofile\b/, '/account', 'Account'],
  [/\bcreate\b|\bopen a market\b|\bmake a market\b/, '/create', 'Create'], [/\bmarkets\b|\bhome\b/, '/markets', 'Markets'],
]
const ADVICE = /\bshould i\b|\bbest (bet|pick|one|odds)\b|\brecommend|\bsuggest|\badvice\b|\bwho (will|is going to) win\b|\bwho wins\b|\b(pick|choose|bet|decide) (one |something |anything )?for me\b|\bpick (one|a bet|a winner)\b|\bsure (bet|win)\b|\bguarantee|\byou (think|fancy|reckon|like|prefer)\b|\bwhatever\b|\bsurprise me\b|\bup to you\b|\byour (pick|choice|favou?rite)\b|\b(looks|something|anything) good\b|\brandom\b|\bworth (it|a bet|betting|backing)\b|\b(favou?rite|underdog)s?\b|\b(who|which)ever\b|\bcopy\b|\bauto(matic(ally)?|bet)?\b/
/** A bet for later, or only if something else happens. "When they play Leeds" only names the match. */
const LATER = /\bremind me\b|^(if|when|once|whenever|every)\b.*\b(put|bet|buy|place|stake|sell)\b|\b(put|bet|buy|place|stake|sell)\b.*\b((if|when|once|until|unless|whenever) (?!((they|he|she|it) )?(play|plays|face|faces|meet|meets)\b)|every (day|week|game|match|time)\b)/
const SELL = /\bsell\b|\bswap\b|\btake (my |the )?(money|cash|stake) (off|out|back)\b|\b(bets?|money|stake) back\b|\b(take|lock in) (my |the |some )?profits?\b|\b(bin|ditch|scrap|drop) my\b|\bcash ?(me )?out\b|\b(get|want|me) (me )?(out|rid)\b|\b(close|exit|dump|offload) (my|the|all|this)\b/
/** Nothing takes a placed bet back, but it can be sold. */
const UNDO = /\b(cancel|undo|reverse|refund|remove|delete|withdraw)\b.*\b(bets?|stake)\b/
const NOT_NOW = /\b(dont|do not|never|not) (want to )?(sell|cash|cancel)\b/
/** "How is my Saka bet doing", but not "put my bet on Saka". */
const HOLDING = /\bmy\b.*\b(bets?|shares|position)\b|\b(what|which) (did|have) i (bet|buy|bought)\b|\bcost me\b|\b(did|have) i (pay|paid|win|won|lose|lost)\b/
const PLACING = /\b(put|place|set|make|bet|stake|use|double|add|my bet is)\b(?= )(?!s\b).*\b(on|to)\b|\bmy bet is\b/
const TEST_MONEY = /\b(withdraw|deposit|top up|faucet|cash in|real money|free money)\b|\badd (some |more )?(money|funds|cash)\b|\b(get|need|want|more) (some |more )?(money|funds|tusd|test dollars?)\b|\bwhat (is|are|s) (a )?(tusd|test dollars?)\b|\bwhats (a )?tusd\b/
const TEAM_PAGES = /\b(matches|fixtures|games|schedule)\b|\bwho (do|does|are|is)\b.*\bplay(ing|s)?\b|\bnext (match|game|opponent)\b/
const MONEY = /\b(what|which)( \w+)? (do|have) i (hold|own|have|got)\b|\bbalance\b|\bfunds\b|\bmy (open )?(cash|money|bets|positions|shares|profits?|loss|losses|winnings)\b|\bhow much\b.*\b(have i|do i have|i have|i got|left|cash|money)\b|\bleft in my\b|\b(how much )?am i (up|down)\b|\bhow am i doing\b|\bwhat (do i have|have i got)\b|\b(what|which) bets (do i have|have i got|am i in)\b/
/** Words that make it a bet, not a question about the fixtures. */
const BETTING = /\b(put|bet|buy|place|stake|win|wins|beat|beats|lose|loses|draw|score|scores|over|under)\b/
const TIME = /\bwhat time\b|^when\b|\bwhen (is|are|do|does|will)\b|\bkick ?off\b|\bwhat day\b/
const PRICE = /\bprices?\b|\bodds\b|(?<!double )\bchances?\b|\bhow likely\b|\bcosts?\b|\bhow much (is|are)\b/
const SKIP = new Set('cancel undo reverse refund remove delete withdraw swap for money stake back off last how doing going did has have lost won winning losing pay paid cost what which bought buy worth much was are still and both with shares'.concat(' sell cash out get rid exit dump offload everything anything want now can you could help from my the a an bet bets on position positions shares share all of to win beat close please yes no half some').split(' '))

export async function priceReply(bet: Choice, now: number, load: Load): Promise<Reply> {
  if (bet.kind === 'match' && ownPriced(bet.match, bet.bet.pick, now)) {
    const own = await load.price(bet.match.id, bet.bet.pick).then((p) => ({ p }), () => null)
    if (!own) return { text: DOWN }
    bet = { ...bet, bet: { ...bet.bet, price: own.p } }
  }
  let price: number, chance: number
  if (bet.kind === 'market') chance = price = cents(bet.yes ? priceYesBps(bet.market) : 10_000 - priceYesBps(bet.market))
  else {
    if (!bet.bet.price) return { text: 'There’s no price for that bet right now.' }
    price = cents(bet.bet.price[bet.yes ? 'yes' : 'no'].buy)
    chance = chanceOf(bet.bet, bet.yes)!
  }
  return { text: `${bet.title} costs ${price}¢ a share, a ${chance}% chance.`, buttons: [{ label: 'Set up this bet', act: { kind: 'bet', bet, amount: null }, main: true }] }
}

export function betReply(bet: Choice, amount: string | null): Reply {
  const much = amount === null ? 0 : Number(amount)
  if (!(much > 0) || (bet.kind === 'match' && much > MOST)) {
    const why = much > MOST ? `The most you can bet at once is ${MOST} tUSD. How much?` : 'How much?'
    return { text: `${bet.title}. ${why}`, buttons: [5, 10, 25, 50].map((a) => ({ label: `${a} tUSD`, act: { kind: 'bet', bet, amount: String(a) } })) }
  }
  return { text: `${bet.title}, for ${tusdDown(toUnits(amount!))} tUSD. Check it, then press Buy yourself.`, buttons: [{ label: 'Check and buy', act: { kind: 'bet', bet, amount }, main: true }] }
}

/** Whether the answer needs what somebody holds, which takes a moment to read. */
export function asksAboutHoldings(text: string): boolean {
  const t = plain(text)
  return [SELL, UNDO, HOLDING, MONEY].some((re) => re.test(t))
}

/** The held bets somebody means. "Saka and Villa" means both; "my bet" means all of them. */
function heldIn(t: string, owned: Owned[], clubs: Club[]): Owned[] {
  const full = (s: string) => plain(s).replace(/\bbtc\b/g, 'bitcoin').replace(/\beth\b/g, 'ethereum')
  // "The wolves one" is the bet that says Timberwolves.
  const said = full(t).split(' ').filter((w) => w.length > 2 && !SKIP.has(w) && !/^\d+$/.test(w))
  const teams = clubs.map((c) => plain(c.team.short)), words = [...new Set([...said, ...teams])]
  if (!words.length) return owned
  const score = (o: Owned) => words.filter((w) => has(full(o.title), w)).length
  const best = Math.max(0, ...owned.map(score)), hits = owned.filter((o) => score(o) > 0)
  return /\b(and|both|or)\b/.test(t) ? hits : hits.filter((o) => score(o) === best)
}

export async function command(text: string, k: Known, load: Load): Promise<Reply> {
  const t = plain(text)
  if (/^(help|hi|hello|hey)?( there| callboard)?$|^(thanks|thank you|thx|ok|okay|cool|nice|great|yes|no)$|\bwhat can you do\b|\bhow (do|does) (this|it|you|callboard) work\b|\bhow (do i|can i|to) (bet|play|start|use)\b/.test(t)) return { text: HELP }
  if (ADVICE.test(t)) return { text: 'I don’t choose bets. Name the bet and the amount, and I’ll set it up for you.' }
  const signIn: Reply = { text: 'Sign in first, then ask me again.', buttons: [{ label: 'Sign in', act: { kind: 'signin' }, main: true }] }
  const clubs = find(figures(t), clubsOf(k.matches ?? []), [], () => false).clubs.flat()

  if (NOT_NOW.test(t)) return { text: 'Okay, nothing is sold.' }
  if (LATER.test(t)) return { text: 'I can only set up a bet to place now, not one for later.' }
  if (/^(please )?(sign|log) ?(me )?(in|out|up)\b/.test(t)) return k.signedIn ? { text: /out/.test(t) ? 'You can sign out on the Account page.' : 'You are signed in.', buttons: [{ label: 'Open Account', act: { kind: 'go', to: '/account' }, main: true }] } : { ...signIn, text: 'Sign in to bet with your own test dollars.' }
  if (TEST_MONEY.test(t) && !UNDO.test(t)) return { text: 'tUSD is a test dollar with no value. It can’t be paid in or taken out as real money.', buttons: [{ label: 'Open Account', act: { kind: 'go', to: '/account' }, main: true }] }

  if (SELL.test(t) || UNDO.test(t)) {
    if (/\b(and|then)\b/.test(t) && (/\b(bet|put|buy|place|stake|back) (\$?\d|a \d)/.test(figures(t)) || /\b(and|then) (then )?(bet|put|buy|place|stake|back)\b/.test(t))) return { text: 'One thing at a time. Type the first one, then the next.' }
    if (!k.signedIn) return signIn
    if (!k.owned) return { text: BETS_DOWN }
    const see: Button = { label: 'See my bets', act: { kind: 'go', to: '/portfolio' }, main: true }
    if (!k.owned.length) return { text: 'You have no open bets to sell.' }
    const hits = heldIn(t, k.owned, clubs)
    if (!hits.length) return { text: 'You don’t hold an open bet on that.', buttons: [see] }
    const ready = hits.filter((o) => o.sell), first = UNDO.test(t) ? 'A placed bet can’t be cancelled, but it can be sold. ' : ''
    if (!ready.length) return { text: hits.length === 1 ? `${hits[0].title}: this bet can’t be sold right now.` : 'Those bets can’t be sold right now.', buttons: [see] }
    if (ready.length === 1 && hits.length === 1) {
      const [o] = ready
      return { text: `${first}${o.title}. ${o.worth === null ? '' : `Your shares are worth ${tusdDown(o.worth)} tUSD now. `}${/\bhalf\b|\d/.test(t) ? 'Set how many to sell in the form. ' : ''}Nothing is sold until you press Sell.`, buttons: [{ label: 'Open the sell form', act: { kind: 'go', to: o.sell! }, main: true }] }
    }
    return { text: `${first}Which bet?`, buttons: [...ready.slice(0, 6).map((o): Button => ({ label: o.title, act: { kind: 'go', to: o.sell! } })), ...(ready.length > 6 ? [see] : [])] }
  }
  if (MONEY.test(t) && !/\d/.test(t)) {
    if (!k.signedIn) return signIn
    if (k.balance === null || !k.owned) return { text: 'Your balance can’t be read right now. Try again in a moment.' }
    // A bet without a price right now is counted, but not given a made-up value.
    const known = k.owned.filter((o) => o.worth !== null), rest = k.owned.length - known.length
    const bets = `open bets ${tusdDown(known.reduce((sum, o) => sum + o.worth!, 0n))} tUSD`
    return { text: `Cash ${tusdDown(k.balance)} tUSD, ${bets}${rest ? `, and ${rest} ${rest === 1 ? 'bet' : 'bets'} without a price right now` : ''}.`, buttons: [{ label: 'Open portfolio', act: { kind: 'go', to: '/portfolio' }, main: true }] }
  }
  if (HOLDING.test(t) && !PLACING.test(t) && !/\d/.test(t)) {
    if (!k.signedIn) return signIn
    if (!k.owned) return { text: BETS_DOWN }
    const [o, ...more] = heldIn(t, k.owned, clubs), open: Button = { label: 'Open portfolio', act: { kind: 'go', to: '/portfolio' }, main: true }
    if (!o) return { text: 'You don’t hold an open bet on that. Finished bets are in your portfolio.', buttons: [open] }
    return { text: more.length ? 'Every bet, what it cost and how it ended is in your portfolio.' : `${o.title}. ${o.worth === null ? 'There’s no price for it right now.' : `Your shares are worth ${tusdDown(o.worth)} tUSD now.`} What it cost is in your portfolio.`, buttons: [open] }
  }
  if ((TEAM_PAGES.test(t) || /^(open|go to|take me to) /.test(t)) && !/\bmarket\b/.test(t) && !BETTING.test(t) && clubs.length && !/\d/.test(t) && k.matches) {
    const plays = (m: Match, c: Club) => [m.home, m.away].some((x) => clubKey(m.league, x) === c.key)
    const any = k.matches.filter((m) => phaseOf(m, k.now) !== 'finished' && clubs.some((c) => plays(m, c))).sort((a, b) => a.kickoff - b.kickoff)
    // "Villa v Leeds" is one match, not every match of both.
    const both = any.filter((m) => clubs.every((c) => plays(m, c))), next = both.length ? both : any
    if (!next.length) return { text: `${clubs[0].team.short} has no match in the coming days.` }
    return { text: 'Which match do you want to open?', buttons: next.slice(0, 6).map((m) => ({ label: `${m.home.short} v ${m.away.short}, ${new Date(m.kickoff * 1000).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' })}`, act: { kind: 'go', to: `/match/${m.id}` } })) }
  }
  if (/^(open|show|go to|go|take me to|see)\b|^(my |the )?(sports|portfolio|leaderboard|account|create|markets|home)( page)?$/.test(t)) {
    const p = PAGES.find(([re]) => re.test(t))
    if (p) return { text: `Here is ${p[2]}.`, buttons: [{ label: `Open ${p[2]}`, act: { kind: 'go', to: p[1] }, main: true }] }
  }
  if (!k.matches || !k.markets) return { text: DOWN }
  if (TIME.test(t) && clubs.length) {
    const next = k.matches.filter((m) => phaseOf(m, k.now) !== 'finished' && clubs.some((c) => [m.home, m.away].some((x) => clubKey(m.league, x) === c.key))).sort((a, b) => a.kickoff - b.kickoff)[0]
    if (!next) return { text: `${clubs[0].team.short} has no match in the coming days.` }
    const when = new Date(next.kickoff * 1000).toLocaleString('en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    return { text: `${next.home.short} v ${next.away.short} ${phaseOf(next, k.now) === 'live' ? 'is being played now' : `starts ${when}`}.`, buttons: [{ label: 'Open the match', act: { kind: 'go', to: `/match/${next.id}` }, main: true }] }
  }

  const price = PRICE.test(t)
  const said = price ? t.replace(/^(show|tell|give|check|see)( me)?\b/, '').replace(/\b(what|whats|is|are|the|prices?|odds|chances?|of|for|how|likely|much|does|it|costs?|a)\b/g, ' ') : text
  const a = await ask(said, { matches: k.matches, names: k.names, markets: k.markets, now: k.now }, load).catch(() => null)
  if (!a) return { text: DOWN }
  if ('bet' in a) return price ? priceReply(a.bet, k.now, load) : betReply(a.bet, a.amount)
  // Without the squads, "Saka" is only a word it doesn't know.
  if (!k.names && (a.ask === WHICH || a.ask === 'Did you mean this?')) return { text: 'Player names can’t be read right now. Name a team, or try again in a moment.' }
  if (!a.options.length) return { text: a.ask }
  return { text: a.ask, buttons: a.options.map((o) => ({ label: o.label, act: 'say' in o ? { kind: 'say', text: price ? `price ${o.say}` : o.say } : price ? { kind: 'price', bet: o.next } : { kind: 'bet', bet: o.next, amount: a.amount } })) }
}

/** The first sentence is the title of the pop-up, the rest goes under it. "C.J. McCollum" is not two sentences. */
export function inTwo(text: string): [string, string] {
  const [, first, rest] = /^(.*?[a-z0-9%’”)][.?!]) (?=[A-Z“])(.*)$/s.exec(text) ?? []
  return first ? [first.replace(/\.$/, ''), rest] : [text.replace(/\.$/, ''), '']
}
