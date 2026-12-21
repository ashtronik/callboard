# Callboard

[![CI](https://github.com/ashtronik/callboard/actions/workflows/ci.yml/badge.svg)](https://github.com/ashtronik/callboard/actions/workflows/ci.yml)

**A prediction market on Stellar where every market opens at an evidence-based estimate, and whoever opens a market earns 1% of every trade on it.**

Trade real football and NBA fixtures, crypto prices, politics, AI and anything else people open a market on. Opening odds come from a model (Elo + Poisson for football, Elo for the NBA, a lognormal model for prices), and the estimate is saved on chain with the market. After that, traders set the price. Price markets settle themselves from two oracles (Reflector, cross-checked with RedStone). Everything else settles through propose → dispute → council on chain.

**Live app: https://callboard-markets.vercel.app** · Stellar **testnet** · tUSD is a test dollar with no value.

**Demo video (1:55, step by step): https://drive.google.com/file/d/1PoUaJph5rbSIwiAJJimo611j4iMrBR2x/view?usp=sharing**: guest sign-in → buy → position → estimate → sell half → open a market → portfolio → leaderboard, recorded on the live testnet app.

Built for Stellar Hacks: Full Orbit (DoraHacks, Dec 2026). All code was written during the hackathon (first commit after Dec 14, 2026 16:00 UTC).

| Try it in 30 seconds | |
|---|---|
| **Guest** | Open the live app → **Sign in** → **Try as a guest**. You get a test wallet with 1,000 tUSD, kept in your browser. No sign-up. |
| **Google** | **Continue with Google**. You get a Callboard account with an app wallet and 1,000 tUSD, granted once. |
| **Your own wallet** | **Connect a Stellar wallet** (Varial/Freighter, xBull, Albedo, Lobstr, Hana… via Stellar Wallets Kit), set it to Testnet, then **Account → Get 1,000 tUSD**. You approve every trade in your wallet. |

## Who it is for
- **Fans and traders** who want to call a match or a price and get paid if they are right.
- **Market creators**, such as community managers, sports writers and analysts, who want to earn from the questions they ask. Half of every 2% trade fee goes to the creator, credited the moment the trade happens.

## Verify it on chain (testnet, checked Dec 19, 2026)

Current contracts (`deployments/testnet.json`):

| Contract | ID |
|---|---|
| Callboard (markets, pools, fees, resolution) | [`CAKLSX4LBWBXOORYYIGQ2UUSPXAKYGB2UPVFXSPXHWCFY5MDVFCXBX7S`](https://stellar.expert/explorer/testnet/contract/CAKLSX4LBWBXOORYYIGQ2UUSPXAKYGB2UPVFXSPXHWCFY5MDVFCXBX7S) |
| tUSD (test dollar + hourly faucet) | [`CCMD63MVNIEZ6ORQ7OLGLJHGKZ73PREKUSWK7MI5UZ2QPPK75DQ7I34R`](https://stellar.expert/explorer/testnet/contract/CCMD63MVNIEZ6ORQ7OLGLJHGKZ73PREKUSWK7MI5UZ2QPPK75DQ7I34R) |
| Accounts registry (one user, one grant, one owner per wallet) | [`CD5KKWOD7H6ZW5WU5OXNYZMENRCGQE2IJ3ZU2JBT6ODMNT43DIZ4VRWW`](https://stellar.expert/explorer/testnet/contract/CD5KKWOD7H6ZW5WU5OXNYZMENRCGQE2IJ3ZU2JBT6ODMNT43DIZ4VRWW) |
| Reflector (primary price oracle) | `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63` |
| RedStone adapter (cross-check oracle) | `CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3` |

One transaction per feature:

| Feature | What happened | Tx |
|---|---|---|
| Price market settled by two oracles | Market #1 "BTC above $42,500 on Dec 17 at 20:00 UTC?" → **YES**. Reflector $45,847.17, RedStone $45,912.26 (0.14% apart, under the 1% limit) | [eb88c219…](https://stellar.expert/explorer/testnet/tx/eb88c2198bafaf696de53df3a7d98b4d62107bafbd331ddc8deb8629e7600f7e) |
| Same, ETH | Market #2 "ETH above $1,250…" → **YES**. Reflector $1,487.27, RedStone $1,485.30 | [251d3a23…](https://stellar.expert/explorer/testnet/tx/251d3a23cacfcfd7fc42605624b071e1d48ecc6523c7f8f73333af550ced27cf) |
| Match result proposed with a bond | Market #4 "Boston Celtics beat the Washington Wizards?" proposed YES by the keeper | [5733b693…](https://stellar.expert/explorer/testnet/tx/5733b693ac2822ab9570725c757b7e1f9902e1236de0494107681e7fff24f035) |
| …finalized after the dispute window | Market #4 resolved YES, no dispute | [93e4978e…](https://stellar.expert/explorer/testnet/tx/93e4978e35684f80f27e9e93b2fa4389b6bd6395ed0b95fae342ff0891e365d6) |
| Market opened at a model estimate | Market #231 "Will the New York Knicks beat the San Antonio Spurs?" opened at **39.1%** from basketball Elo (not a flat default). The estimate is stored in the market's rules | [6abc7f6c…](https://stellar.expert/explorer/testnet/tx/6abc7f6cad02942f7b1200c6671a365526a3bae76ba9d1f0ad914cacc6197173) |
| Trade on a pool (creator earns 1%) | Market #229: buy NO for 100 tUSD, fee 2 tUSD (1 to creator) | [c5e44019…](https://stellar.expert/explorer/testnet/tx/c5e44019c2eeffc3a9a7c420df50368294a406055135eb50d32b908ead9b49d8) |
| Sell back to the pool | Market #120: sell 66.67 NO shares for 31.29 tUSD | [571a6780…](https://stellar.expert/explorer/testnet/tx/571a6780f0bd04bb1c79c38b7e0197bcfc5c6bc38ddad03f3590e703873924d6) |
| Creator claims fees | Creator claim on the current contract | [5b15ec8e…](https://stellar.expert/explorer/testnet/tx/5b15ec8e42de145c42801ef46cc919eca85b90375c9304c800b7dc2ff4300132) |
| Self-custody wallet: claim test dollars | Freighter (Varial) wallet `GAGP…ERYG` on testnet signs the tUSD `faucet` call → 1,000 tUSD | [7e55fdc8…](https://stellar.expert/explorer/testnet/tx/7e55fdc826c29231314dc91b8fe10946066b8d3a0f30bda4b3afc2ae6279296a) |
| Self-custody wallet: trade | Same wallet buys YES on market #41 "Will Brentford beat Newcastle?" for 10 tUSD, approved in Freighter | [2a3ff730…](https://stellar.expert/explorer/testnet/tx/2a3ff730abd2fa90d450394c1153d3e6ce5502fbd331a378e3a14bc5b258a149) |

Earlier proof on the v1 contract (`deployments/testnet-v1.json`): a BTC market settled NO from Reflector $43,767.31 vs RedStone $43,733.34 ([5deace6f…](https://stellar.expert/explorer/testnet/tx/5deace6fc01da90f08c7a98e711dff0283ee208c9320b7b5528c54c762678bb3)).

## What is real and what is not

| Part | Status |
|---|---|
| Contracts: markets, fixed-product pools, fees, oracle settlement, propose/dispute/council, redeem | **Real**, deployed on testnet, 24 tests |
| Opening estimates (football Elo + Poisson, NBA Elo, lognormal prices, curated evidence for other markets) | **Real**: computed from public result feeds and prices; the snapshot is saved on chain in the market's rules |
| Bookmaker consensus (The Odds API) as one input to sports estimates | **Built, off on the live deployment** (no API key set); without it the model runs alone, as designed |
| Sports fixtures and results | **Real**: public feed (fixturedownload.com), opened 7 days ahead, results proposed after full time |
| Price settlement | **Real**: Reflector at the close slot, refused if stale or more than 1% from RedStone |
| Google sign-in and app wallet | **Real**, but the app wallet is **custodial and testnet-only** (keys derived on the server) |
| Self-custody wallets | **Real**: Stellar Wallets Kit; ownership proved by a signed SEP-10-style challenge |
| Money | **Test only**: tUSD has no value; anyone can claim 1,000 tUSD per wallet per hour |
| Council | **One admin key on testnet**, not a multisig. It can only rule disputed markets and change bond/window settings; it cannot move user funds |
| Audit | **Not audited** |

## How to run

Needs **Node 22.12+**. Contracts additionally need Rust 1.84+ with `wasm32v1-none` and Stellar CLI 30.0.1.

```bash
cd web && npm install && npm run dev
```

Open http://localhost:5173 → **Sign in** → **Try as a guest**. That's the whole demo: it runs against the deployed testnet contracts (`deployments/testnet.json`), and no environment variables are needed for guest or wallet trading.

Google sign-in and the app wallet need server secrets. Copy `web/.env.example` to `web/.env.local` and fill it in (names only; no secrets are in this repo). Add `ALLOW_DEV_LOGIN=1` there for a local-only test login.

Checks (all run in CI):

```bash
cargo test                                  # 24 contract tests (callboard 16, accounts 5, tusd 3)
cd web && npm run typecheck && npm test     # 11 web tests
cd web && npm run build                     # production build
node --test estimate/test/*.test.mjs        # 8 estimate-engine tests
cd keeper && npm ci && npm test             # 8 keeper tests
```

Operator commands:

```bash
scripts/deploy.sh                           # deploy fresh contracts to testnet (writes deployments/testnet.json)
scripts/bindings.sh                         # regenerate the web app's typed contract clients
cd keeper && KEEPER_SECRET=<testnet secret> DRY_RUN=1 node keeper.mjs   # preview what the keeper would open/settle
```

## How it works

```
 public data ──► keeper (GitHub Actions, hourly) ──► Callboard contract ◄── web app (Vercel)
 fixtures,        opens markets at a model estimate,   markets, pools,        trade, sell, create,
 results,         settles price markets,               fees, resolution       portfolio, leaderboard
 prices           proposes and finalizes results            ▲
                                                Reflector ──┤ cross-check ── RedStone
```

- **One contract, many markets** (`contracts/callboard/src/lib.rs`). `create_market` (line 382) seeds a YES/NO pool. One tUSD mints one YES and one NO share, so every share is fully backed. `buy`/`sell` (lines 470, 513) keep `yes × no` from falling, with slippage limits.
- **Creators earn.** `take_fee` (line 328) splits the 2% fee: 1% to the creator, 1% to the protocol. Creators withdraw with `claim_creator_fees` (line 774).
- **Price markets** settle in `settle_price` (line 593) from Reflector at the close slot, cross-checked with RedStone (`src/oracle.rs`). Settlement is refused if a price is stale or the two are more than 1% apart, and the market goes Invalid after 12 hours without data.
- **Event markets**: `propose` with a 50 tUSD bond (line 643), then a 2-hour `dispute` window (line 665), then `finalize` (line 686). Disputed markets go to `rule` (line 705), and the right side takes both bonds. `redeem` pays 1 tUSD per winning share (line 724).
- **Estimate engine** (`estimate/`):
  - Football: Elo + Poisson goals model, `footballModel` in `estimate/football.mjs:148`.
  - NBA: Elo, `basketballModel` at line 181.
  - Prices: lognormal from realised volatility, `priceEstimate` in `estimate/index.mjs:79`.
  - Optional bookmaker consensus: odds converted to probabilities with the margin removed (`estimate/odds.mjs`), then blended as one signal (`estimate/combine.mjs`).
  - The snapshot is embedded in the rules after a `[callboard-estimate]` tag (`embedEstimate`, `index.mjs:115`).
  - The web app shows it next to the live price in `web/src/components/EstimatePanel.tsx`.
- **Match markets**: a football match is three markets (home, draw, away) sharing a `group` key, shown as one card.
- **Accounts** (`contracts/accounts`, `web/server/`):
  - Google ID tokens are verified on the server (`google.ts`). The account id is an HMAC of the Google subject, so no email goes on chain (`keys.ts`).
  - `register` grants 1,000 tUSD exactly once (`contracts/accounts/src/lib.rs:131`).
  - Wallet links (line 165) need a signed challenge (`web/server/link.ts`).
  - Sessions are HttpOnly cookies, and the request origin is checked on writes (`session.ts`, `http.ts`).
- **Keeper** (`keeper/keeper.mjs`): every action is an ordinary contract call anyone could make.

## Data sources
- Fixtures and results: [fixturedownload.com](https://fixturedownload.com) public JSON (no key).
- Team crests: ESPN public team lists, cached in `web/src/data/crests.json`.
- Prices: Reflector and RedStone on Stellar testnet; daily closes for volatility (`estimate/price.mjs`).
- Curated non-sports markets: sources and evidence in `markets/curated.json`.
- Optional: The Odds API (`ODDS_API_KEY`), off on the live deployment.

## Limits and what's next
- Testnet only, not audited, single-key council (see the table above).
- Binary markets only: a match's three prices need not sum to exactly 100%.
- No outside liquidity providers; only the creator's seed.
- In-app trade history covers the RPC event window (about 7 days on testnet).
- Markets opened before Dec 17, 2026 used flat league averages (45/26/29) before the estimate engine shipped. Markets can't be edited on chain, so they trade as they are. Early keeper runs also opened some duplicate year-end price ladders.
- Sports results come from one public feed. A wrong result can be disputed, and disputes are ruled by the council.
- **Mainnet path:**
  - Move app-wallet keys to a KMS, or to per-user smart accounts with passkeys and spending limits.
  - Replace tUSD with USDC.
  - Make the council a multisig.
  - Add outside liquidity providers.

## License
MIT
