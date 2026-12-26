// GET /api/live: matches with their real prices.
//   (nothing)            every match from the last day to five days ahead
//   ?match=ID            one match with everything offered on it
//   ?players=ID          the player bets on one match
//   ?names               everyone who plays in the coming matches
//   ?match=ID&pick=NAME  the live price of one bet
//   ?who=ADDRESS         every bet an address made, running and finished
//   ?history[=ADDRESS]   what everyone, or one address, did in the last week
//   ?record              how often people are right, from every finished bet,
//                        and the money bet so far
//   ?settle              gives finished bets their result and pays everyone;
//                        anyone may ask, because it only does what is due
// POST /api/live: buy or sell one bet at the real price right now. The bet is
// named by `match` and `pick`, or by its number once it is open.
// Signed in: placed from the person's app wallet. Otherwise `who` is a wallet
// address, and the signed price goes back for that wallet to submit itself.
import { Buffer } from 'node:buffer'
import { StrKey } from '@stellar/stellar-sdk'
import { handle, HttpError, json, readJson, requireSameOrigin } from '../server/http.js'
import { latest, latestOn } from '../server/history.js'
import { appWalletFor } from '../server/keys.js'
import { betsOf, listMatch, listMatches, listNames, listPlayers, livePrice, playersFor, readMatchId } from '../server/list.js'
import { quoteFor, trade, type TradeRequest } from '../server/live.js'
import { openBet } from '../server/liveOps.js'
import { SQUAD_FOR } from '../server/players.js'
import { readRecords } from '../server/record.js'
import { getSession } from '../server/session.js'
import { settle } from '../server/settle.js'
import { LIVE_ERRORS, MAX_BET, SIGN_WITHIN } from '../src/lib/liveRules.js'

const MAX_QTY = 10n ** 15n

function whole(v: unknown, name: string, max: bigint): bigint {
  if (typeof v !== 'string' || !/^\d{1,19}$/.test(v) || BigInt(v) < 1n || BigInt(v) > max) throw new HttpError(400, `${name} is invalid.`)
  return BigInt(v)
}

/** Everything about a trade except which bet it is. */
function readTrade(b: Record<string, unknown>): Omit<TradeRequest, 'bet'> {
  if (b.action !== 'buy' && b.action !== 'sell') throw new HttpError(400, 'action must be buy or sell.')
  if (typeof b.yes !== 'boolean') throw new HttpError(400, 'yes must be true or false.')
  if (typeof b.request !== 'string' || !/^[\w-]{8,64}$/.test(b.request)) throw new HttpError(400, 'request is invalid.')
  if (typeof b.before !== 'number' || !Number.isSafeInteger(b.before)) throw new HttpError(400, 'before is invalid.')
  const buy = b.action === 'buy'
  const qty = whole(b.qty, 'qty', MAX_QTY)
  // The contract refuses it too, but by then a new bet would have been opened for nothing.
  if (buy && qty > MAX_BET) throw new HttpError(...LIVE_ERRORS[109])
  return {
    buy,
    yes: b.yes,
    qty,
    seen: whole(b.seen, 'seen', 9_900n),
    request: b.request,
    // Counted from the press, not from now: a slow connection can deliver it a minute late.
    before: Math.min(b.before, Date.now() + SIGN_WITHIN),
  }
}

/** Reads which bet it is, opening it on Stellar if this is its first buyer. */
async function readBet(b: Record<string, unknown>, t: Omit<TradeRequest, 'bet'>, who: string): Promise<bigint> {
  if (b.bet !== undefined) return whole(b.bet, 'bet', 10n ** 12n)
  if (typeof b.match !== 'string' || typeof b.pick !== 'string') throw new HttpError(400, 'Name the bet by match and pick.')
  if (!t.buy) throw new HttpError(400, 'Selling needs the number of the bet.')
  return (await openBet(...readMatchId(b.match), b.pick, { who, amount: t.qty })).id
}

/**
 * Shared by everyone for `seconds`. After that the last answer still goes out
 * at once while a new one is fetched, so nobody waits; `at` says how old it is.
 * A trade never uses these prices: it reads its own.
 */
const cached = (seconds: number) => ({ headers: { 'cache-control': `public, max-age=0, s-maxage=${seconds}, stale-while-revalidate=3600` } })

/** Vercel answers repeats itself for this long, so asking often costs nothing. */
const SETTLE_EVERY = 30

/** Most trades and payouts one answer holds. */
const HISTORY = 100
const ON_ONE_MATCH = 25

export const GET = handle(async (req) => {
  const { search, searchParams: q } = new URL(req.url)
  // Every spelling of an address has its own shared answer, so a made-up one
  // would cost a new look at every source. Only the pages' own spelling counts.
  // Vercel hands ":" on as "%3A", so a value has two spellings here.
  const spelled = (word: string, value: string) => search === `?${word}=${value}` || search === `?${word}=${encodeURIComponent(value)}`
  const only = (word: string, value?: string) => {
    if (value === undefined ? search !== word : !spelled(word, value)) throw new HttpError(400, `Use ${value === undefined ? word || 'no words' : `?${word}=${value}`} on its own.`)
  }
  if (q.has('settle')) {
    only('?settle')
    return json(await settle(), { headers: { 'cache-control': `public, max-age=0, s-maxage=${SETTLE_EVERY}` } })
  }
  const players = q.get('players')
  if (players !== null) {
    only('players', players)
    const { until, ...found } = await listPlayers(players)
    return json(found, cached(playersFor(found.pricesDown, until - Date.now())))
  }
  if (q.has('names')) {
    only('?names')
    const names = await listNames()
    return json({ ...names, at: Date.now() }, cached(names.missing ? 60 : SQUAD_FOR / 1_000))
  }
  if (q.has('record')) {
    only('?record')
    return json({ ...await readRecords(), at: Date.now() }, cached(60))
  }
  const history = q.get('history')
  if (history !== null) {
    if (history) only('history', history)
    else only('?history')
    return json({ entries: await latest(HISTORY, history || undefined), at: Date.now() }, history ? undefined : cached(15))
  }
  const on = q.get('trades')
  if (on !== null) {
    only('trades', on)
    readMatchId(on)
    return json({ entries: await latestOn(on, ON_ONE_MATCH), at: Date.now() }, cached(15))
  }
  const match = q.get('match'), pick = q.get('pick'), who = q.get('who')
  if (who) return json({ bets: await betsOf(who) })
  if (match && pick) return json(await livePrice(match, pick))
  if (match) {
    // A page can be opened with anything behind /match/, so this is "no such match".
    if (!spelled('match', match)) throw new HttpError(404, 'No such match.', 'not_found')
    const found = await listMatch(match)
    return json({ match: found, at: Date.now() }, cached(found.pricesDown ? 3 : 15))
  }
  only('')
  const matches = await listMatches()
  return json({ matches, at: Date.now() }, cached(matches.some((m) => m.pricesDown) ? 3 : 30))
})

export const POST = handle(async (req) => {
  requireSameOrigin(req)
  const body = await readJson<Record<string, unknown>>(req)
  const wanted = readTrade(body)
  if (typeof body.who === 'string') {
    if (!StrKey.isValidEd25519PublicKey(body.who)) throw new HttpError(400, 'That is not a Stellar address.')
    const { quote, sig } = await quoteFor(body.who, { ...wanted, bet: await readBet(body, wanted, body.who) })
    return json({ ok: true, quote, sig: sig.toString('hex') })
  }
  const s = await getSession(req)
  if (!s) throw new HttpError(401, 'Sign in to continue.', 'signed_out')
  const app = appWalletFor(Buffer.from(s.uid, 'hex'))
  if (app.publicKey() !== s.app) throw new HttpError(401, 'Session no longer matches this account. Sign in again.')
  return json({ ok: true, ...(await trade(app, { ...wanted, bet: await readBet(body, wanted, app.publicKey()) })) })
})
