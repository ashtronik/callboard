# Callboard

**A prediction market on Stellar where anyone can open a market and earn 1% of every trade on it.**

Trade on real football and NBA fixtures, crypto prices and anything else people open a market on. Prices are live probabilities set by a trading pool; price markets settle themselves from oracles, and everything else is resolved by a propose → dispute → council process on chain.

**Live app: https://callboard-markets.vercel.app** (Stellar testnet)

Built for Stellar Hacks: Full Orbit (DoraHacks, Dec 2026). Runs on Stellar **testnet** with **tUSD**, a test dollar with no value.

**Three ways in:** sign in with Google (you get a Callboard account with an app wallet and 1,000 tUSD, once), connect your own Stellar wallet (Varial/Freighter, xBull, Albedo, Lobstr, Hana… via Stellar Wallets Kit; you sign every trade), or try as a guest (a test wallet kept in your browser).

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
cd web && npm install && npm run dev      # the app and its API, against the deployed testnet contracts
```

Open http://localhost:5173 and choose **Try as a guest** (no setup needed). Contract IDs come from `deployments/testnet.json`. Google sign-in and the app wallet need server secrets in `web/.env.local` (names in `web/.env.example`); with `ALLOW_DEV_LOGIN=1` a local-only test login appears.

```bash
cargo test                                # 24 contract tests
cd web && npm test                        # 9 web tests (formatting, match grouping, wallet-link challenge, account ids)
cd keeper && npm test                     # 6 keeper tests (fixtures → markets, results, name matching, strikes)
scripts/deploy.sh                         # deploy fresh contracts to testnet (writes deployments/testnet.json)
scripts/bindings.sh                       # regenerate the web app's typed contract clients
cd keeper && npm ci && KEEPER_SECRET=<testnet secret> node keeper.mjs   # open/settle markets once (DRY_RUN=1 to preview)
```

## Accounts and wallets
| Piece | How it works | Where |
|---|---|---|
| Account identity | Google ID token verified on the server (Google JWKS, audience, issuer, verified email); the account id is an HMAC of the Google subject with a server pepper, so no email or name goes on chain | `web/server/google.ts`, `web/server/keys.ts` |
| Account registry (Soroban) | One record per account: app wallet, one-time grant flag, linked external wallets. Enforces one record per user, the grant exactly once, and one account per external wallet | `contracts/accounts` (5 tests), testnet `CD5KKWOD7H6ZW5WU5OXNYZMENRCGQE2IJ3ZU2JBT6ODMNT43DIZ4VRWW` |
| App wallet | Testnet key derived on the server (HKDF of a master secret and the account id), never sent to the browser; the server signs only whitelisted actions for the signed-in user. Custodial and testnet-only, labelled as such in the app | `web/server/actions.ts`, `web/api/tx.ts` |
| 1,000 tUSD once | `register(user, app_wallet, grant = true)` is atomic and fails if the account exists, so only the request that registered pays; re-login never pays again | `web/server/provision.ts` |
| External wallets | Linking proves ownership: the wallet signs a SEP-10-style challenge (sequence 0, can never be submitted, 5-minute expiry, bound to the session); the server verifies the signature, then writes the link. The wallet keeps its own balance; the account balance is never replaced | `web/server/link.ts`, `web/api/wallet/*` |
| Sessions | HttpOnly, Secure, SameSite=Lax cookie (HS256, 30 days); state-changing API calls also check the request origin | `web/server/session.ts`, `web/server/http.ts` |

Server code runs as Vercel functions in `web/api` (Web Request/Response handlers); `npm run dev` serves the same handlers locally through a small Vite plugin. Secrets live only in environment variables (see `web/.env.example`).

**Mainnet path (not built):** move app-wallet keys to a KMS/HSM or to per-user smart accounts with passkeys and spending policies; keep external self-custody first-class; replace tUSD with a real stablecoin such as USDC.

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
