# Callboard

**A prediction market on Stellar where anyone can open a market and earn 1% of every trade on it.**

Trade on real football and NBA fixtures, crypto prices and anything else people open a market on. Prices are live probabilities set by a trading pool; price markets settle themselves from oracles, and everything else is resolved by a propose → dispute → council process on chain.

**Live app: https://callboard-stellar.vercel.app** (Stellar testnet)

Built for Stellar Hacks: Full Orbit (DoraHacks, Dec 2026). Runs on Stellar **testnet** with **tUSD**, a test dollar with no value. Open the app and you get a test wallet with 1,000 tUSD; no extension or sign-up needed.

## Who it is for
- **Fans and traders** who want to call a match or a price and get paid if they are right.
- **Market creators** (community managers, sports writers, analysts) who want to earn from the markets they open: half of every 2% trade fee goes to the creator, the moment the trade happens.

## What works today (testnet, checked Dec 16, 2026)

| Feature | Where | How to check |
|---|---|---|
| Open a market: question, rules, source, close time, seed liquidity, opening odds | `contracts/callboard/src/lib.rs` `create_market` | Web: Open a market |
| Buy / sell YES and NO on a fixed-product pool, slippage limits, live quotes | `buy`, `sell`, `quote_buy`, `quote_sell`; `src/math.rs` | Web: any market page |
| 2% fee per trade: 1% to the market creator, 1% to the protocol; creators claim any time | `take_fee`, `claim_creator_fees` | Web: Portfolio, creator card on each market |
| Price markets settle from **Reflector** at the close slot, cross-checked with **RedStone**; refuse if stale or >1% apart; Invalid after 12h without data | `settle_price`, `src/oracle.rs` | Test `disagreeing_oracles_refuse_to_settle`, live tx below |
| Event markets: propose with a 50 tUSD bond → 2h dispute window → finalize, or council ruling on a dispute (right side takes both bonds) | `propose`, `dispute`, `finalize`, `rule` | Tests `event_market_resolves_optimistically`, `disputed_market_goes_to_council_and_winner_takes_bonds` |
| Redeem 1 tUSD per winning share (0.50 per share if Invalid) | `redeem`, `claim_pool` | Test `price_market_settles_from_oracle_and_pays_out` |
| **Real sports fixtures**: Premier League, La Liga, Serie A, Bundesliga (Home / Draw / Away markets per match) and NBA, opened automatically 7 days ahead, results proposed automatically after the match | `keeper/sports.mjs`, `keeper/keeper.mjs` | Web: Sports |
| Daily BTC / ETH / XLM price markets and year-end price ladders, settled by oracles | `keeper/keeper.mjs` | Web: Markets → Crypto, Stellar |
| Contract safety: solvency after many trades, slippage, closed-market and bad-input refusals | `contracts/callboard/src/test.rs` (16 tests), `contracts/tusd` (3 tests) | `cargo test` |
| Live oracle strip on price markets (current Reflector price vs strike; settled Reflector + RedStone prices) | `web/src/pages/MarketPage.tsx` `OracleStrip` | Web: any Crypto/Stellar price market |
| Quick bet from any match card, live trades feed, portfolio with profit/loss, creator leaderboard | `web/src/components/QuickTrade.tsx`, `LiveTrades.tsx`, `pages/Portfolio.tsx`, `pages/Leaderboard.tsx` | Web |

### Live proof: an oracle-settled market (v1 contract)
| Step | Tx |
|---|---|
| Create "Will BTC be above $43,900 at the close?" (1,000 tUSD seed) | [9406e377…](https://stellar.expert/explorer/testnet/tx/9406e37705c84bdb40168d01ee0e9c5d21810c2d24cd7dbfe9b8d85ec96b551f) |
| Buy YES for 100 tUSD → 187.25 shares, price 50% → 54.66%, creator earns 1 tUSD | [3b3428d4…](https://stellar.expert/explorer/testnet/tx/3b3428d4b2c80b1add732121aaf2cb85a7446de1b798f0c2aba373f4aa8a81cd) |
| Settle after close: Reflector BTC **$43,767.31**, RedStone **$43,733.34** (0.08% apart) → **NO** | [5deace6f…](https://stellar.expert/explorer/testnet/tx/5deace6fc01da90f08c7a98e711dff0283ee208c9320b7b5528c54c762678bb3) |

v1 contract: `CCORRRSFBBDS2WBOYNBFYXRLVB5ENFJV5ZEL7J47YR5QLDGDO6XXPD6J` (`deployments/testnet-v1.json`). The current version adds the `group` and `image` fields used for match cards.

### Current deployment (`deployments/testnet.json`)
- Callboard: [`CAKLSX4LBWBXOORYYIGQ2UUSPXAKYGB2UPVFXSPXHWCFY5MDVFCXBX7S`](https://stellar.expert/explorer/testnet/contract/CAKLSX4LBWBXOORYYIGQ2UUSPXAKYGB2UPVFXSPXHWCFY5MDVFCXBX7S)
- tUSD: [`CCMD63MVNIEZ6ORQ7OLGLJHGKZ73PREKUSWK7MI5UZ2QPPK75DQ7I34R`](https://stellar.expert/explorer/testnet/contract/CCMD63MVNIEZ6ORQ7OLGLJHGKZ73PREKUSWK7MI5UZ2QPPK75DQ7I34R)
- Reflector (testnet, primary oracle): `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63`
- RedStone adapter (testnet, cross-check): `CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3`

## How to run

Needs Node 22.12+, and for contracts Rust with the `wasm32v1-none` target plus Stellar CLI 30.0.1.

```bash
cd web && npm install && npm run dev      # the app, against the deployed testnet contracts
```

Open http://localhost:5173 and press **Start with 1,000 test dollars**. No environment variables are needed: contract IDs come from `deployments/testnet.json` (override with `VITE_*` vars, see `web/.env.example`).

```bash
cargo test                                # 19 contract tests
cd web && npm test                        # 6 web tests (formatting, match grouping)
cd keeper && npm test                     # 6 keeper tests (fixtures → markets, results, name matching, strikes)
scripts/deploy.sh                         # deploy fresh contracts to testnet (writes deployments/testnet.json)
scripts/bindings.sh                       # regenerate the web app's typed contract clients
cd keeper && npm ci && KEEPER_SECRET=<testnet secret> node keeper.mjs   # open/settle markets once (DRY_RUN=1 to preview)
```

## How it works
- **One contract, many markets** (`contracts/callboard`). Each market is a YES/NO question with its own pool. One tUSD mints one YES + one NO share, so every share is fully backed; the pool keeps `yes × no` from falling, so prices are `no / (yes + no)`.
- **Creators earn**: the creator seeds the pool (min 100 tUSD) and gets 1% of every trade. After resolution they collect the pool's shares like any trader.
- **Match markets**: a football match is three markets (home win, draw, away win) sharing a `group` key, shown together as one match card. Opening odds are long-run league averages (45 / 26 / 29; NBA home 55%); trading moves them.
- **Keeper** (`keeper/`, GitHub Actions every hour): opens fixtures and price markets, settles price markets, proposes match results from the public results feed, finalizes undisputed proposals. Every keeper action is an ordinary contract call anyone could make.
- **Web app** (`web/`, Vite + React + TypeScript): reads markets from the contract and trade history from RPC `getEvents`; signs with a browser test wallet.

## Data sources
- Fixtures and results: [fixturedownload.com](https://fixturedownload.com) public JSON feeds (no key).
- Team crests: ESPN public team lists (no key), cached in `web/src/data/crests.json` by `keeper/crests.mjs`.
- Prices: Reflector and RedStone on Stellar testnet.

## Not built yet / limits
- Testnet only; tUSD has no value. Not audited.
- The council is a single admin key on testnet, not a multisig. It can only rule disputed markets, change the bond and dispute window, and withdraw protocol fees; it cannot move user positions or collateral.
- Binary markets only; a football match is three linked binary markets, so its three prices need not sum to exactly 100%.
- No outside liquidity providers (only the creator's seed).
- Trade history in the app is limited to the RPC event window (about 7 days on testnet).
- Early keeper runs opened extra year-end ladder markets (two duplicate ETH strikes, then a second set of BTC/ETH/XLM strikes at the next run's prices). Markets can't be deleted, so they all trade normally. Fixed: strikes in `keeper/strikes.mjs`, one ladder per coin in `keeper/keeper.mjs` `yearEndLadders`.
- Sports results are proposed from one public feed; a wrong result can be disputed but the dispute is ruled by the council.

## License
MIT
