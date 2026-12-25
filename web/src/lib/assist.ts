// What the assistant can do with a typed command: set up a bet, give a price,
// open the sell form, tell a balance, open a page. It reads commands only. It
// never chooses a bet, and nothing here can place or sell one.
import { ask, WHICH, type Choice, type Load } from './ask'
import { chanceOf, phaseOf, type Match, type Names } from './bets'
import { priceYesBps, type Market } from './chain'
import { cents, toUnits, tusd } from './format'
import type { Owned } from './held'
import { clubKey, clubsOf, find } from './who'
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

/** Null means it is still loading. */
export interface Known { matches: Match[] | null; names: Names | null; markets: Market[] | null; owned: Owned[] | null; now: number; signedIn: boolean; balance: bigint | null }

export const HELP = 'I can set up a bet, check a price, open the sell form for a bet you hold, tell you your balance, or open a page.'
const LOADING = 'Prices are still loading. Try again in a moment.'
const DOWN = 'Prices can’t be read right now. Try again in a moment.'
/** The contract takes no more than this on a match bet at once. */
export const MOST = 100

const PAGES: [RegExp, string, string][] = [
  [/\bsports?\b|\bmatches\b|\bfixtures\b/, '/sports', 'Sports'], [/\bportfolio\b/, '/portfolio', 'Portfolio'],
  [/\bleaderboard\b|\brankings?\b|\bwho (is|s) (top|first|winning|best|leading)\b|\btop (traders?|players?|callers?)\b/, '/leaderboard', 'Leaderboard'], [/\baccount\b|\bwallets?\b|\bprofile\b/, '/account', 'Account'],
  [/\bcreate\b|\bopen a market\b|\bmake a market\b/, '/create', 'Create'], [/\bmarkets\b|\bhome\b/, '/', 'Markets'],
]
const ADVICE = /\bshould i\b|\bbest (bet|pick|one|odds)\b|\brecommend|\bsuggest|\badvice\b|\bwho (will|is going to) win\b|\bwho wins\b|\b(pick|choose|bet|decide) (one |something |anything )?for me\b|\bpick (one|a bet|a winner)\b|\bsure (bet|win)\b|\bguarantee|\byou (think|fancy|reckon|like|prefer)\b|\bwhatever\b|\bsurprise me\b|\bup to you\b|\byour (pick|choice|favou?rite)\b|\b(looks|something|anything) good\b|\brandom\b|\bauto(matic(ally)?|bet)?\b/
const SELL = /\bsell\b|\bcash ?(me )?out\b|\b(get|want|me) (me )?(out|rid)\b|\b(close|exit|dump|offload) (my|the|all|this)\b/
const MONEY = /\bbalance\b|\bfunds\b|\bmy (open )?(cash|money|bets|positions|shares|profits?|loss|losses|winnings)\b|\bhow much\b.*\b(have i|do i have|i have|i got|left|cash|money)\b|\bleft in my\b|\bwhat (do i have|have i got)\b/
const TIME = /\bwhat time\b|\bwhen\b|\bkick ?off\b|\bwhat day\b/
const PRICE = /\bprices?\b|\bodds\b|(?<!double )\bchances?\b|\bhow likely\b|\bcosts?\b|\bhow much (is|are)\b/
const SKIP = new Set('sell cash out get rid exit dump offload everything anything want now can you could help from my the a an bet bets on position positions shares share all of to win beat close please yes no half some'.split(' '))

export function priceReply(bet: Choice): Reply {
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
  return { text: `${bet.title}, for ${tusd(toUnits(amount!))} tUSD. Check it, then press Buy yourself.`, buttons: [{ label: 'Check and buy', act: { kind: 'bet', bet, amount }, main: true }] }
}

export async function command(text: string, k: Known, load: Load): Promise<Reply> {
  const t = plain(text)
  if (/^(help|hi|hello|hey)?( there| callboard)?$|\bwhat can you do\b/.test(t)) return { text: HELP }
  if (ADVICE.test(t)) return { text: 'I don’t choose bets. Name the bet and the amount, and I’ll set it up for you.' }
  const signIn: Reply = { text: 'Sign in first, then ask me again.', buttons: [{ label: 'Sign in', act: { kind: 'signin' }, main: true }] }
  const clubs = find(figures(t), clubsOf(k.matches ?? []), [], () => false).clubs.flat()

  if (SELL.test(t)) {
    if (!k.signedIn) return signIn
    if (!k.owned) return { text: 'Your bets are still loading. Try again in a moment.' }
    const see: Button = { label: 'See my bets', act: { kind: 'go', to: '/portfolio' }, main: true }
    if (!k.owned.length) return { text: 'You have no open bets to sell.' }
    // "The wolves one" is the bet that says Timberwolves.
    const words = [...t.replace(/\bbtc\b/g, 'bitcoin').replace(/\beth\b/g, 'ethereum').split(' ').filter((w) => w.length > 2 && !SKIP.has(w) && !/^\d+$/.test(w)), ...clubs.map((c) => plain(c.team.short))]
    const score = (o: Owned) => { const q = plain(o.title).replace(/\bbtc\b/g, 'bitcoin').replace(/\beth\b/g, 'ethereum'); return words.filter((w) => has(q, w)).length }
    const best = Math.max(...k.owned.map(score))
    if (words.length && best === 0) return { text: 'You don’t hold an open bet on that.', buttons: [see] }
    const hits = words.length ? k.owned.filter((o) => score(o) === best) : k.owned
    const ready = hits.filter((o) => o.sell)
    if (!ready.length) return { text: hits.length === 1 ? `${hits[0].title}: this bet can’t be sold right now.` : 'Those bets can’t be sold right now.', buttons: [see] }
    if (ready.length === 1) {
      const [o] = ready
      return { text: `${o.title}. ${o.worth === null ? '' : `Your shares are worth ${tusd(o.worth)} tUSD now. `}Nothing is sold until you press Sell.`, buttons: [{ label: 'Open the sell form', act: { kind: 'go', to: o.sell! }, main: true }] }
    }
    return { text: 'Which bet?', buttons: [...ready.slice(0, 6).map((o): Button => ({ label: o.title, act: { kind: 'go', to: o.sell! } })), ...(ready.length > 6 ? [see] : [])] }
  }
  if (MONEY.test(t) && !/\d/.test(t)) {
    if (!k.signedIn) return signIn
    if (k.balance === null || !k.owned) return { text: 'Your balance is still loading. Try again in a moment.' }
    // A bet without a price right now is counted, but not given a made-up value.
    const known = k.owned.filter((o) => o.worth !== null), rest = k.owned.length - known.length
    const bets = `open bets ${tusd(known.reduce((sum, o) => sum + o.worth!, 0n))} tUSD`
    return { text: `Cash ${tusd(k.balance)} tUSD, ${bets}${rest ? `, and ${rest} ${rest === 1 ? 'bet' : 'bets'} without a price right now` : ''}.`, buttons: [{ label: 'Open portfolio', act: { kind: 'go', to: '/portfolio' }, main: true }] }
  }
  if (/^(open|show|go to|go|take me to|see)\b/.test(t)) {
    const p = PAGES.find(([re]) => re.test(t))
    if (p) return { text: `Here is ${p[2]}.`, buttons: [{ label: `Open ${p[2]}`, act: { kind: 'go', to: p[1] }, main: true }] }
  }
  if (!k.matches || !k.markets) return { text: LOADING }
  if (TIME.test(t) && clubs.length) {
    const next = k.matches.filter((m) => phaseOf(m, k.now) !== 'finished' && clubs.some((c) => [m.home, m.away].some((x) => clubKey(m.league, x) === c.key))).sort((a, b) => a.kickoff - b.kickoff)[0]
    if (!next) return { text: `${clubs[0].team.short} has no match in the coming days.` }
    const when = new Date(next.kickoff * 1000).toLocaleString('en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    return { text: `${next.home.short} v ${next.away.short} ${phaseOf(next, k.now) === 'live' ? 'is being played now' : `starts ${when}`}.`, buttons: [{ label: 'Open the match', act: { kind: 'go', to: `/match/${next.id}` }, main: true }] }
  }

  const price = PRICE.test(t)
  const said = price ? t.replace(/\b(what|whats|is|are|the|prices?|odds|chances?|of|for|how|likely|much|does|it|costs?|a)\b/g, ' ') : text
  const a = await ask(said, { matches: k.matches, names: k.names, markets: k.markets, now: k.now }, load).catch(() => null)
  if (!a) return { text: DOWN }
  if ('bet' in a) return price ? priceReply(a.bet) : betReply(a.bet, a.amount)
  // Without the squads, "Saka" is only a word it doesn't know.
  if (!k.names && (a.ask === WHICH || a.ask === 'Did you mean this?')) return { text: 'Player names are still loading. Try again in a moment.' }
  return { text: a.ask, buttons: a.options.map((o) => ({ label: o.label, act: 'say' in o ? { kind: 'say', text: price ? `price ${o.say}` : o.say } : price ? { kind: 'price', bet: o.next } : { kind: 'bet', bet: o.next, amount: a.amount } })) }
}
