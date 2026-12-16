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

const dep = JSON.parse(readFileSync(new URL('../deployments/testnet.json', import.meta.url)))
const curated = JSON.parse(readFileSync(new URL('../markets/curated.json', import.meta.url)))
const DRY = process.env.DRY_RUN === '1'
const UNIT = 10_000_000n
const DEC14 = 100_000_000_000_000n
const DAILY_FEEDS = ['BTC', 'ETH', 'XLM']

if (!process.env.KEEPER_SECRET) throw new Error('KEEPER_SECRET is not set')
const kp = Keypair.fromSecret(process.env.KEEPER_SECRET)
const signer = contract.basicNodeSigner(kp, dep.networkPassphrase)
const base = { rpcUrl: dep.rpcUrl, networkPassphrase: dep.networkPassphrase, publicKey: kp.publicKey(), ...signer }
const cb = await contract.Client.from({ ...base, contractId: dep.callboard })
const tusd = await contract.Client.from({ ...base, contractId: dep.tusd })

const now = () => Math.floor(Date.now() / 1000)
const log = (...a) => console.log(new Date().toISOString(), ...a)

async function send(label, tx) {
  if (DRY) { log('[dry-run]', label); return null }
  try {
    const sent = await tx.signAndSend()
    log('ok', label, sent.sendTransactionResponse?.hash ?? '')
    return sent.result
  } catch (e) {
    log('fail', label, String(e.message ?? e).split('\n')[0].slice(0, 200))
    return null
  }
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
  if (bal < need) await send(`mint ${need / UNIT} tUSD for seeds`, await tusd.mint({ to: kp.publicKey(), amount: need * 2n }))
}

/** Reflector's latest price for a feed, as a JS number in USD. */
async function latestPrice(feed) {
  const c = await contract.Client.from({ ...base, contractId: dep.reflector })
  const asset = { tag: 'Other', values: [feed] }
  const p = (await c.lastprice({ asset })).result
  return p ? Number(p.price) / 1e14 : null
}

function roundStrike(usd) {
  const mag = 10 ** Math.floor(Math.log10(usd))
  const step = mag / (usd >= 1000 ? 4 : 10)
  return Math.round(usd / step) * step
}

const fmtUsd = (v) => v.toLocaleString('en-US', { maximumFractionDigits: v < 1 ? 4 : 0 })

async function publishCurated(markets) {
  const existing = new Set(markets.map((m) => m.question))
  for (const c of curated) {
    if (existing.has(c.question)) continue
    if (c.close_time <= now() + 3600) continue
    await ensureSeedBalance(BigInt(c.seed ?? 300) * UNIT)
    await send(`create curated: ${c.question}`, await cb.create_market({
      creator: kp.publicKey(), question: c.question, category: c.category, rules: c.rules, source: c.source,
      close_time: BigInt(c.close_time), kind: { tag: 'Event', values: undefined },
      seed: BigInt(c.seed ?? 300) * UNIT, yes_bps: BigInt(c.yes_bps ?? 5000),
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
    await ensureSeedBalance(500n * UNIT)
    await send(`create daily ${feed}`, await cb.create_market({
      creator: kp.publicKey(),
      question: `${feed} above $${fmtUsd(strike)} on ${day} at 20:00 UTC?`,
      category: 'Crypto',
      rules: `Resolves YES if the Reflector ${feed}/USD price for ${day} 20:00 UTC is above $${fmtUsd(strike)}, cross-checked with RedStone (refused if they differ by more than 1%). If no fresh price exists within 12 hours of close, the market resolves Invalid.`,
      source: 'https://reflector.network',
      close_time: BigInt(close),
      kind: { tag: 'Price', values: [{ asset: feed, strike: BigInt(Math.round(strike * 1e6)) * (DEC14 / 1_000_000n), above: true }] },
      seed: 500n * UNIT, yes_bps: 5000n,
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

const markets = await allMarkets()
log(`markets on chain: ${markets.length}, keeper ${kp.publicKey()}`)
await settleAndFinalize(markets)
await publishCurated(markets)
await dailyPriceMarkets(markets)
log('done')
