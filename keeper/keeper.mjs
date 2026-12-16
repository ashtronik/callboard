// Callboard keeper. Runs on a schedule (GitHub Actions) and does four jobs:
// 1. publishes curated markets from markets/curated.json that aren't on chain yet,
// 2. keeps one daily price market open per feed (BTC, ETH, XLM),
// 3. settles price markets whose close time has passed (from the oracles),
// 4. finalizes event markets whose dispute window has passed.
// Every action is an ordinary contract call; the keeper has no special powers
// except that, on testnet, its key is also the tUSD admin used to mint seed liquidity.
//
// Env: KEEPER_SECRET (testnet secret key). Optional: DRY_RUN=1.
import { readFileSync } from 'node:fs'
import { Keypair, contract } from '@stellar/stellar-sdk'
import { LEAGUES, crests, fixtures, marketsFor, matchGroup, resultFor } from './sports.mjs'
import { roundStrike } from './strikes.mjs'

const dep = JSON.parse(readFileSync(new URL('../deployments/testnet.json', import.meta.url)))
const curated = JSON.parse(readFileSync(new URL('../markets/curated.json', import.meta.url)))
const DRY = process.env.DRY_RUN === '1'
const UNIT = 10_000_000n
const DEC14 = 100_000_000_000_000n
const DAILY_FEEDS = ['BTC', 'ETH', 'XLM']
// Open match markets this many days ahead, at most this many new markets per run.
const HORIZON_DAYS = Number(process.env.HORIZON_DAYS ?? 7)
const MAX_NEW = Number(process.env.MAX_NEW ?? 45)
const MATCH_SEED = 2_000n
const PRICE_SEED = 3_000n

if (!process.env.KEEPER_SECRET) throw new Error('KEEPER_SECRET is not set')
const kp = Keypair.fromSecret(process.env.KEEPER_SECRET)
const signer = contract.basicNodeSigner(kp, dep.networkPassphrase)
const base = { rpcUrl: dep.rpcUrl, networkPassphrase: dep.networkPassphrase, publicKey: kp.publicKey(), ...signer }
const cb = await contract.Client.from({ ...base, contractId: dep.callboard })
const tusd = await contract.Client.from({ ...base, contractId: dep.tusd })

const now = () => Math.floor(Date.now() / 1000)
const log = (...a) => console.log(new Date().toISOString(), ...a)

/**
 * Sends a contract call. `tx` may be a built transaction or a function that
 * builds one; a builder is retried (rebuilt and re-simulated) when the
 * network rejects it because state changed after simulation, e.g. another
 * account created a market and took the next market id.
 */
async function send(label, tx, tries = 3) {
  if (DRY) { log('[dry-run]', label); return null }
  for (let i = 0; i < tries; i++) {
    try {
      const built = typeof tx === 'function' ? await tx() : tx
      const sent = await built.signAndSend()
      log('ok', label, sent.sendTransactionResponse?.hash ?? '')
      return sent.result ?? true
    } catch (e) {
      const msg = String(e.message ?? e).split('\n')[0].slice(0, 200)
      if (typeof tx !== 'function' || msg.includes('Error(Contract') || i === tries - 1) {
        log('fail', label, msg)
        return null
      }
      await new Promise((res) => setTimeout(res, 2000))
    }
  }
  return null
}

async function allMarkets() {
  const count = Number((await cb.market_count()).result)
  const out = []
  for (let start = 1; start <= count; start += 50) {
    out.push(...(await cb.markets({ start: BigInt(start), limit: 50 })).result)
  }
  return out
}

async function ensureSeedBalance(need) {
  const bal = (await tusd.balance({ id: kp.publicKey() })).result
  // Mint in large batches so a run doesn't mint before every market.
  const batch = 250_000n * UNIT > need * 2n ? 250_000n * UNIT : need * 2n
  if (bal < need) await send(`mint ${batch / UNIT} tUSD for seeds`, await tusd.mint({ to: kp.publicKey(), amount: batch }))
}

/** Reflector's latest price for a feed, as a JS number in USD. */
async function latestPrice(feed) {
  const c = await contract.Client.from({ ...base, contractId: dep.reflector })
  const asset = { tag: 'Other', values: [feed] }
  const p = (await c.lastprice({ asset })).result
  return p ? Number(p.price) / 1e14 : null
}

const fmtUsd = (v) => v.toLocaleString('en-US', { maximumFractionDigits: v < 1 ? 4 : 0 })

async function publishCurated(markets) {
  const existing = new Set(markets.map((m) => m.question))
  for (const c of curated) {
    if (existing.has(c.question)) continue
    if (c.close_time <= now() + 3600) continue
    await ensureSeedBalance(BigInt(c.seed ?? 2000) * UNIT)
    await send(`create curated: ${c.question}`, () => cb.create_market({
      creator: kp.publicKey(), question: c.question, category: c.category, rules: c.rules, source: c.source,
      group: c.group ?? '', image: c.image ?? '',
      close_time: BigInt(c.close_time), kind: { tag: 'Event', values: undefined },
      seed: BigInt(c.seed ?? 2000) * UNIT, yes_bps: BigInt(c.yes_bps ?? 5000),
    }))
  }
}

async function dailyPriceMarkets(markets) {
  for (const feed of DAILY_FEEDS) {
    const open = markets.some((m) => m.kind.tag === 'Price' && m.kind.values[0].asset === feed &&
      m.resolution.tag === 'Pending' && Number(m.close_time) > now() + 3 * 3600)
    if (open) continue
    const px = await latestPrice(feed)
    if (!px) { log('no price for', feed); continue }
    const strike = roundStrike(px)
    // Close at the next 20:00 UTC at least 12h away.
    const d = new Date(); d.setUTCHours(20, 0, 0, 0)
    while (d.getTime() / 1000 < now() + 12 * 3600) d.setUTCDate(d.getUTCDate() + 1)
    const close = Math.floor(d.getTime() / 1000)
    const day = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
    await ensureSeedBalance(PRICE_SEED * UNIT)
    await send(`create daily ${feed}`, () => cb.create_market({
      creator: kp.publicKey(),
      question: `${feed} above $${fmtUsd(strike)} on ${day} at 20:00 UTC?`,
      category: 'Crypto',
      rules: `Resolves YES if the Reflector ${feed}/USD price for ${day} 20:00 UTC is above $${fmtUsd(strike)}, cross-checked with RedStone (refused if they differ by more than 1%). If no fresh price exists within 12 hours of close, the market resolves Invalid.`,
      source: 'https://reflector.network',
      group: '', image: '',
      close_time: BigInt(close),
      kind: { tag: 'Price', values: [{ asset: feed, strike: BigInt(Math.round(strike * 1e6)) * (DEC14 / 1_000_000n), above: true }] },
      seed: PRICE_SEED * UNIT, yes_bps: 5000n,
    }))
  }
}

/**
 * Year-end ladders: several strikes for the same close time, so the board
 * shows a spread of probabilities. All settle from Reflector + RedStone.
 */
async function yearEndLadders(markets) {
  const close = Math.floor(Date.UTC(2026, 11, 31, 20, 0, 0) / 1000)
  if (close < now() + 6 * 3600) return
  const existing = new Set(markets.map((m) => m.question))
  const specs = [
    { feed: 'BTC', category: 'Crypto', steps: [-0.15, -0.05, 0.05, 0.15] },
    { feed: 'ETH', category: 'Crypto', steps: [-0.15, -0.05, 0.05, 0.15] },
    { feed: 'XLM', category: 'Stellar', steps: [-0.2, -0.1, 0.1, 0.2] },
  ]
  for (const sp of specs) {
    // One ladder per feed: strikes come from the price when it was first
    // opened, so later runs must not open another set at today's prices.
    const hasLadder = markets.some((m) => m.kind.tag === 'Price' && m.kind.values[0].asset === sp.feed &&
      Number(m.close_time) === close)
    if (hasLadder) continue
    const px = await latestPrice(sp.feed)
    if (!px) continue
    for (const st of sp.steps) {
      const strike = roundStrike(px * (1 + st))
      const question = `${sp.feed} above $${fmtUsd(strike)} on Dec 31 at 20:00 UTC?`
      if (existing.has(question)) continue
      existing.add(question)
      // Opening odds lean with distance from today's price.
      const yes = Math.max(1500, Math.min(8500, Math.round(5000 - st * 12000)))
      await ensureSeedBalance(PRICE_SEED * UNIT)
      await send(`create ladder ${question}`, () => cb.create_market({
        creator: kp.publicKey(), question, category: sp.category,
        rules: `Resolves YES if the Reflector ${sp.feed}/USD price for Dec 31, 2026 20:00 UTC is above $${fmtUsd(strike)}, cross-checked with RedStone (refused if they differ by more than 1%). If no fresh price exists within 12 hours of close, the market resolves Invalid.`,
        source: 'https://reflector.network', group: '', image: '', close_time: BigInt(close),
        kind: { tag: 'Price', values: [{ asset: sp.feed, strike: BigInt(Math.round(strike * 1e6)) * (DEC14 / 1_000_000n), above: true }] },
        seed: PRICE_SEED * UNIT, yes_bps: BigInt(yes),
      }))
    }
  }
  const depeg = 'USDC below $0.995 on Dec 31 at 20:00 UTC?'
  if (!existing.has(depeg)) {
    await ensureSeedBalance(PRICE_SEED * UNIT)
    await send(`create ${depeg}`, () => cb.create_market({
      creator: kp.publicKey(), question: depeg, category: 'Stellar',
      rules: 'Resolves YES if the Reflector USDC/USD price for Dec 31, 2026 20:00 UTC is below $0.995 (a depeg), cross-checked with RedStone. If no fresh price exists within 12 hours of close, the market resolves Invalid.',
      source: 'https://reflector.network', group: '', image: '', close_time: BigInt(close),
      kind: { tag: 'Price', values: [{ asset: 'USDC', strike: 99_500_000_000_000n, above: false }] },
      seed: PRICE_SEED * UNIT, yes_bps: 600n,
    }))
  }
}

async function settleAndFinalize(markets) {
  const cfg = (await cb.get_config()).result
  for (const m of markets) {
    if (m.resolution.tag !== 'Pending' || Number(m.close_time) > now()) continue
    if (m.kind.tag === 'Price') {
      await send(`settle #${m.id}`, await cb.settle_price({ id: m.id }))
    } else if (m.status.tag === 'Proposed' && m.proposal.tag === 'Active' &&
      Number(m.proposal.values[0].at + cfg.dispute_window) <= now()) {
      await send(`finalize #${m.id}`, await cb.finalize({ id: m.id }))
    }
  }
}

/** Which outcome a match market is about, from its question pattern. */
function matchOutcome(q) {
  if (q.includes(' ends in a draw?')) return 'draw'
  if (q.includes(' win at ')) return 'away'
  return 'home' // "X win vs Y?" and NBA "X beat the Y?"
}

async function sportsMarkets(markets) {
  const questions = new Set(markets.map((m) => m.question))
  let created = 0
  const horizon = now() + HORIZON_DAYS * 86400
  // Soonest matches first, across all leagues.
  const queue = []
  for (const league of LEAGUES) {
    let fx, crestOf
    try { [fx, crestOf] = await Promise.all([fixtures(league), crests(league)]) } catch (e) { log('feed error', league.slug, e.message); continue }
    for (const f of fx) if (f.kickoff > now() + 3600 && f.kickoff < horizon) queue.push({ league, f, crestOf })
  }
  queue.sort((a, b) => a.f.kickoff - b.f.kickoff)
  for (const { league, f, crestOf } of queue) {
    if (created >= MAX_NEW) break
    // Per-market check, so a match missing one of its markets gets it next run.
    const ms = marketsFor(league, f, crestOf).filter((m) => !questions.has(m.question))
    if (!ms.length) continue
    await ensureSeedBalance(MATCH_SEED * UNIT * BigInt(ms.length))
    for (const m of ms) {
      const id = await send(`create ${league.short} ${m.question}`, () => cb.create_market({
        creator: kp.publicKey(), question: m.question, category: 'Sports', rules: m.rules, source: m.source,
        group: m.group, image: m.image, close_time: BigInt(m.close), kind: { tag: 'Event', values: undefined },
        seed: MATCH_SEED * UNIT, yes_bps: BigInt(m.yes_bps),
      }))
      if (id !== null) questions.add(m.question)
      if (id !== null || DRY) created++
    }
  }
  log(`sports: ${created} new markets (queue ${queue.length})`)
}

/** Propose results for finished matches (anyone can dispute within the window). */
async function proposeSportsResults(markets) {
  const cfg = (await cb.get_config()).result
  const pending = markets.filter((m) => m.group && m.resolution.tag === 'Pending' && m.status.tag === 'Open' &&
    Number(m.close_time) + 2.5 * 3600 < now())
  if (!pending.length) return
  const byLeague = new Map()
  for (const league of LEAGUES) {
    try { byLeague.set(league.short, { league, fx: await fixtures(league) }) } catch (e) { log('feed error', league.slug, e.message) }
  }
  for (const m of pending) {
    const short = m.group.split('|')[0]
    const entry = byLeague.get(short)
    if (!entry) continue
    const f = entry.fx.find((x) => matchGroup(entry.league, x) === m.group)
    let outcome = f ? resultFor(matchOutcome(m.question), f) : null
    if (!outcome && Number(m.close_time) + 48 * 3600 < now()) outcome = 'Invalid'
    if (!outcome) continue
    await ensureSeedBalance(cfg.bond)
    await send(`propose #${m.id} ${outcome}`, await cb.propose({ proposer: kp.publicKey(), id: m.id, outcome: { tag: outcome, values: undefined } }))
  }
}

const markets = await allMarkets()
log(`markets on chain: ${markets.length}, keeper ${kp.publicKey()}`)
await settleAndFinalize(markets)
await proposeSportsResults(markets)
await publishCurated(markets)
await dailyPriceMarkets(markets)
await yearEndLadders(markets)
await sportsMarkets(markets)
log('done')
