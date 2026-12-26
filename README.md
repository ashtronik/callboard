# Callboard

[![CI](https://github.com/ashtronik/callboard/actions/workflows/ci.yml/badge.svg)](https://github.com/ashtronik/callboard/actions/workflows/ci.yml)

**A prediction market on Stellar. Bet on real Premier League and NBA matches at real market prices and get paid without claiming, or open a market on anything else and earn 1% of every trade on it.**

- **Match and player bets.** Who wins, goals, corners, winning margin, a player to score. Prices come from prediction markets and bookmakers, never from us. NBA bets stay open during the game. The result is called when two sources agree, and winners are paid into their wallet.
- **Markets people open.** Crypto, politics, AI, world news or your own question. Traders set the price in an on-chain pool, and the creator earns half of the 2% fee. Price markets settle from two oracles (Reflector, cross-checked with RedStone); the rest settle by propose, dispute and council on chain.
- **Type a bet.** "10 on Arsenal to win" finds the real bet and fills it in. You press Buy. There is no AI model behind it, and it never picks a bet for you.
- **Track records that can't hide losses.** The contract keeps what every person spent and got back on every match bet, and nobody can remove one.

**Live app: https://callboard-markets.vercel.app** · Stellar **testnet** · tUSD is a test dollar with no value.

**Demo video (1:56): https://drive.google.com/file/d/1PoUaJph5rbSIwiAJJimo611j4iMrBR2x/view?usp=sharing**. Recorded on Dec 26 on the live site, as a guest. The assistant gives a price, sets up a bet, asks which match you mean, tells you your balance and opens the sell form; you press every Buy and Sell. Then a player bet, a finished match and its payout, the track record, and opening a market.

Built for Stellar Hacks: Full Orbit (DoraHacks, Dec 2026). All code was written during the hackathon (first commit after Dec 14, 2026 16:00 UTC).

| Try it in 30 seconds | |
|---|---|
| **Guest** | Open the live app → **Sign in** → **Try as a guest**. You get a test wallet with 1,000 tUSD, kept in your browser. No sign-up. |
| **Google** | **Continue with Google**. You get a Callboard account with an app wallet and 1,000 tUSD, granted once. Needed to bet while a game is being played. |
| **Your own wallet** | **Connect a Stellar wallet** (Varial/Freighter, xBull, Albedo, Lobstr, Hana… via Stellar Wallets Kit), set it to Testnet, then **Account → Get 1,000 tUSD**. You approve every trade in your wallet. |

## Who it is for
- **Fans and traders** who want to call a match or a price, get paid if they are right, and show a record that can be checked.
- **Market creators**, such as community managers, sports writers and analysts, who want to earn from the questions they ask. Half of every 2% trade fee on their market goes to them, credited the moment the trade happens.

## Verify it on chain (testnet, checked Dec 26, 2026)

Current contracts (`deployments/testnet.json`):

| Contract | ID |
|---|---|
| Live (match and player bets, reserve, payouts, records) | [`CCY4ZKMCQGRAUHSNGEKM2JNBVSNAQO2AL7KEOUFWBWHFM36UUUFGJ4PM`](https://stellar.expert/explorer/testnet/contract/CCY4ZKMCQGRAUHSNGEKM2JNBVSNAQO2AL7KEOUFWBWHFM36UUUFGJ4PM) |
| Callboard (markets people open: pools, fees, resolution) | [`CAKLSX4LBWBXOORYYIGQ2UUSPXAKYGB2UPVFXSPXHWCFY5MDVFCXBX7S`](https://stellar.expert/explorer/testnet/contract/CAKLSX4LBWBXOORYYIGQ2UUSPXAKYGB2UPVFXSPXHWCFY5MDVFCXBX7S) |
| tUSD (test dollar + hourly faucet) | [`CCMD63MVNIEZ6ORQ7OLGLJHGKZ73PREKUSWK7MI5UZ2QPPK75DQ7I34R`](https://stellar.expert/explorer/testnet/contract/CCMD63MVNIEZ6ORQ7OLGLJHGKZ73PREKUSWK7MI5UZ2QPPK75DQ7I34R) |
| Accounts registry (one user, one grant, one owner per wallet) | [`CD5KKWOD7H6ZW5WU5OXNYZMENRCGQE2IJ3ZU2JBT6ODMNT43DIZ4VRWW`](https://stellar.expert/explorer/testnet/contract/CD5KKWOD7H6ZW5WU5OXNYZMENRCGQE2IJ3ZU2JBT6ODMNT43DIZ4VRWW) |
| Reflector (primary price oracle) | `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63` |
| RedStone adapter (cross-check oracle) | `CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3` |

**Match bets.** Both people in these rows are our own test accounts.

| Feature | What happened | Tx |
|---|---|---|
| One person backs Yes | "Lakers to beat 76ers": 8 tUSD on Yes, 14 shares | [36a5f866…](https://stellar.expert/explorer/testnet/tx/36a5f86631e88d60d5b0a15cf406a950ae964ce86b0f007fca2a2f443d9ae76c) |
| Another backs No | Same bet: 12 tUSD on No, 26.13 shares | [97a51cc3…](https://stellar.expert/explorer/testnet/tx/97a51cc32ec7c18926845445d2663d5ea51364ff6af6dce9cb3d8e25bada2879) |
| Real result called | The 76ers won. ESPN and the prediction market agreed, so the bet was called **No** | [42bc325c…](https://stellar.expert/explorer/testnet/tx/42bc325c972b03081a456cd7b0f17a42499def4aaa76e8b666228b7b5a812d72) |
| Winner paid | 26.13 tUSD to the No side, 0 to the Yes side, after the 10-minute hold | [1c3a735a…](https://stellar.expert/explorer/testnet/tx/1c3a735a87492fb42a4181b99e7a73ab75bf169d977793b9b12860515af563a8) |
| Bet on a player | "Nicolas Jackson to score v Leeds": 5 tUSD on Yes, priced by bookmakers | [7e666390…](https://stellar.expert/explorer/testnet/tx/7e666390606fd5ceb172b54364c029963c7c5494d0881026f1415fe0530b4a41) |
| Bought during a real game | "Spurs to beat Knicks by 5 or more", first quarter, Dec 25: 5 tUSD on Yes | [bd20daa0…](https://stellar.expert/explorer/testnet/tx/bd20daa05b188fb2269788d71c8f0a8f620704e8376ba953ad0cc066cc6bb38f) |
| Sold during the same game | Half of it sold back for 4.09 tUSD | [2c383ca4…](https://stellar.expert/explorer/testnet/tx/2c383ca4155cfc11863dcc1c417c5439dbb28047a972f878af5715a31ffd21f5) |

The last two are on the live contract we used before the current one ([`CDM35IDH…RF34T54`](https://stellar.expert/explorer/testnet/contract/CDM35IDHXO7ALFR2EBRZFHJT4KEVON5FKXY2TEWDK24YKZYALRF34T54)). It was replaced to add permanent records.

**Markets people open** (Callboard contract):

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
| Self-custody wallet: match bet | Same wallet bets 5 tUSD on Man Utd to beat Nottingham Forest, then sells half before kick-off, both approved in Varial | [27756d4b…](https://stellar.expert/explorer/testnet/tx/27756d4b93395d8b8dee1df5b98861c6b88fc468acc3f109482a27f66cdf2739), [e2b0761a…](https://stellar.expert/explorer/testnet/tx/e2b0761a595f8b3330db937314f3287e208fcda0b3d904d7247a1fae6cd9c5c6) |

Earlier proof on the v1 contract (`deployments/testnet-v1.json`): a BTC market settled NO from Reflector $43,767.31 vs RedStone $43,733.34 ([5deace6f…](https://stellar.expert/explorer/testnet/tx/5deace6fc01da90f08c7a98e711dff0283ee208c9320b7b5528c54c762678bb3)).

## What is real and what is not

| Part | Status |
|---|---|
| Contracts: match bets, markets, pools, fees, oracle settlement, propose/dispute/council, payouts | **Real**, deployed on testnet, 51 tests |
| Match prices | **Real**: prediction markets, read through CoinStats. No fresh price, no bet |
| Player prices | **Real**: bookmakers, read through The Odds API, with their profit taken out by our own formula. "2 or more" for a player can be worked out from the price for one; the app says so when it is |
| The other side of a match bet | **Our own reserve** of test dollars held by the contract, not another trader |
| Match results and payouts | **Real**: called when two sources agree, then paid. The payouts above were started by hand with `scripts/live.mjs settle`, the same code the 15-minute schedule in `web/vercel.json` runs |
| Football during play | **Off.** See "Betting during a game" below |
| Opening estimates for markets our keeper opens | **Real**: a volatility model for coin prices, with its snapshot saved on chain in the market's rules; for the curated list, the evidence is in `markets/curated.json` |
| Price settlement | **Real**: Reflector at the close slot, refused if stale or more than 1% from RedStone |
| Google sign-in and app wallet | **Real**, but the app wallet is **custodial and testnet-only** (keys derived on the server) |
| Self-custody wallets | **Real**: Stellar Wallets Kit; ownership proved by a signed SEP-10-style challenge |
| Money | **Test only**: tUSD has no value; anyone can claim 1,000 tUSD per wallet per hour |
| Who must be trusted | Match bets: our server sets the price it signs, and our operator key calls the result. Markets: a council of **one admin key**, which can only rule disputed markets and change bond/window settings; it cannot move user funds |
| Audit | **Not audited** |

## How to run

Needs **Node 22.12+**. Contracts additionally need Rust 1.84+ with `wasm32v1-none` and Stellar CLI 30.0.1.

```bash
cd web && npm install && npm run dev
```

Open http://localhost:5173 → **Sign in** → **Try as a guest**. It runs against the deployed testnet contracts (`deployments/testnet.json`). With no environment variables you can trade, sell and open markets. **Matches are listed without prices, because those need the two price keys below, so use the live app to try match bets.**

Everything else needs server settings. Copy `web/.env.example` to `web/.env.local` and fill it in (names only; no secrets are in this repo):

| Setting | What it turns on |
|---|---|
| `GOOGLE_CLIENT_ID`, `SESSION_SECRET`, `APP_WALLET_MASTER`, `USER_ID_PEPPER`, `ADMIN_SECRET` | Google sign-in and app wallets |
| `COINSTATS_API_KEY` | Match prices |
| `ODDS_API_KEY` | Player prices |
| `LIVE_PRICE_SECRET`, `LIVE_OPERATOR_SECRET` | Placing match bets. They must belong to the live contract you use, so deploy your own (below) |
| `ALLOW_DEV_LOGIN=1` | A test login for local use only |

Checks (CI runs the tests, lint and build):

```bash
cargo test                                  # 51 contract tests (live 27, callboard 16, accounts 5, tusd 3)
cd web && npm run typecheck && npm test     # 1,259 web and server tests
cd web && npm run build                     # production build
node --test estimate/test/*.test.mjs        # 6 estimate-engine tests
cd keeper && npm ci && npm test             # 6 keeper tests
```

Operator commands:

```bash
scripts/deploy.sh                           # deploy fresh tUSD, Callboard and Accounts contracts (writes deployments/testnet.json)
scripts/deploy-live.sh                      # then the live contract: makes its two keys, fills its reserve
scripts/bindings.sh                         # regenerate the web app's typed contract clients
node scripts/live.mjs settle                # call results and pay everyone who is due
cd keeper && KEEPER_SECRET=<testnet secret> DRY_RUN=1 node keeper.mjs   # preview what the keeper would open/settle
```

## How it works

```
 prediction markets ─┐                      signed price
 bookmakers ─────────┼─► server (Vercel) ─────────────────► Live contract ◄──┐
 ESPN: scores, stats ┘   prices, results, payouts           bets, reserve    │
                                                                             ├── web app
 prices, evidence ─────► keeper (GitHub Actions, hourly) ─► Callboard ◄──────┘
                         opens, settles, finalizes          contract
                                          Reflector ── cross-check ── RedStone
```

### Match bets
1. **A price is signed for one person.** The server reads the real price and signs it for one person, one bet and one size (`quoteFor`, `web/server/live.ts:138`). A signature lasts at most 60 seconds and works once.
2. **The contract checks everything again** (`contracts/live/src/lib.rs`: `buy` line 373, `sell` line 427). It refuses more than 100 tUSD at once, more than 2,000 tUSD of possible loss on one bet, and any trade its reserve can't fully cover.
3. **The price can't slip far.** Never more than 1¢ worse than you saw before the match or 3¢ during it, and never more than 5% less back (`worstPrice`, `web/src/lib/liveRules.ts:23`). A better price has no limit.
4. **Two sources must agree on the result**: ESPN's final numbers, and how the prediction market that priced the bet paid out. For players it is two separate ESPN records of the match. If they differ, nobody is paid yet (`nextStep`, `web/server/settle.ts:42`).
5. **Then a hold, then the payout.** A result can be corrected for 10 minutes; 1 hour for goalscorers, cards and corners; 12 hours for other player numbers. After that anyone can call `pay` (line 476), and the money only goes to the person who holds the bet.
6. **Nobody is stuck.** If no result is called within 48 hours of the planned start, anyone can turn the bet into refunds (`refund_late`, line 490).

A bet is only opened on Stellar when the first person buys it.

### Betting during a game
Somebody watching a game can see a basket before the price moves. So during play the server waits 6 seconds after the press, only accepts a price taken after that wait, and checks the match again (`look`, `web/server/live.ts:83`). We set this from recordings of real matches:

- **NBA is open.** In the quarter of Spurs at Knicks we recorded on Dec 25, seeing a basket first was worth about 0.5¢ a share after the 6 seconds, less than the fee on a 50¢ share. Bets close for the last 5 minutes and overtime, because one basket is worth far more then (`isClosing`, `web/server/match.ts:87`).
- **Football is closed from kick-off.** In a match we recorded on Dec 26, one goal moved the price by about 60¢, and ESPN showed the goals 22 to 53 seconds late. Six seconds is not enough there.
- Player bets close at the start in both sports. Guests and outside wallets can bet before a match, not during it: a signed price held in an outside wallet could be kept back while watching.

### Markets people open
- **One contract, many markets** (`contracts/callboard/src/lib.rs`). `create_market` (line 382) seeds a YES/NO pool. One tUSD mints one YES and one NO share, so every share is fully backed. `buy`/`sell` (lines 470, 513) keep `yes × no` from falling, with slippage limits.
- **Creators earn.** `take_fee` (line 328) splits the 2% fee: 1% to the creator, 1% to the protocol. Creators withdraw with `claim_creator_fees` (line 774).
- **Price markets** settle in `settle_price` (line 593) from Reflector at the close slot, cross-checked with RedStone (`src/oracle.rs`). Settlement is refused if a price is stale or the two are more than 1% apart, and the market goes Invalid after 12 hours without data.
- **Event markets**: `propose` with a 50 tUSD bond (line 643), then a 2-hour `dispute` window (line 665), then `finalize` (line 686). Disputed markets go to `rule` (line 705), and the right side takes both bonds. `redeem` pays 1 tUSD per winning share (line 724).
- **Keeper** (`keeper/keeper.mjs`): keeps daily and year-end price markets and a curated list open, settles and finalizes. It opens price markets at a model estimate (`priceEstimate`, `estimate/index.mjs:71`) and writes that snapshot into the rules (`embedEstimate`, line 107). It no longer opens match markets; the ones already open still get their results.

### Typed bets, records and accounts
- **Typed bets** (`ask`, `web/src/lib/ask.ts:123`; `command`, `web/src/lib/assist.ts:99`) are plain rules that run in the browser. If a command could mean two bets, it asks.
- **Records** (`finished`, `web/server/record.ts:41`) are worked out from contract storage. People are ranked after 10 finished match bets.
- **Accounts** (`contracts/accounts`, `web/server/`): Google ID tokens are verified on the server (`google.ts`). The account id is an HMAC of the Google subject, so no email goes on chain (`keys.ts`). `register` grants 1,000 tUSD exactly once (`contracts/accounts/src/lib.rs:131`). Wallet links (line 165) need a signed challenge (`link.ts`). Sessions are HttpOnly cookies, and the request origin is checked on writes (`session.ts`, `http.ts`).

## Data sources
- Match prices: prediction markets through the [CoinStats API](https://coinstats.app/api-docs) (key).
- Player prices: bookmakers through [The Odds API](https://the-odds-api.com) (key).
- Fixtures, scores, player numbers, club logos and colours: ESPN's public data (no key). It is not an official API, so it can change without notice.
- Results of match markets opened before live bets: [fixturedownload.com](https://fixturedownload.com) (no key).
- Price markets: Reflector and RedStone on Stellar testnet; daily closes for volatility from CoinGecko, or Kraken if it does not answer (`estimate/price.mjs`).
- Curated markets: sources and evidence in `markets/curated.json`.

## Limits and what's next
- Testnet only, not audited, and the trust points listed above.
- Premier League and NBA only.
- A match bet during play takes about 15 seconds to place. When a price or an answer from Stellar is late it can take over a minute, or be refused with nothing placed.
- Anyone can make the server open an offered bet on Stellar by naming a wallet that has enough tUSD. It costs them nothing and costs us a small testnet fee. No money of theirs or anyone else's moves.
- Trade history covers about 7 days, which is how long Stellar's public testnet server keeps events. Holdings and match-bet records are read from contract storage, so they don't depend on it.
- Markets people open are Yes/No only, and the creator's seed is the only liquidity.
- Markets can't be edited on chain. Older ones stay as they were opened: some match markets used flat league averages (45/26/29), and early keeper runs opened some duplicate year-end price markets.
- **Mainnet path:**
  - Move app-wallet keys to a KMS, or to per-user smart accounts with passkeys and spending limits.
  - Replace tUSD with USDC.
  - Make the council and the operator multisigs.
  - Add outside liquidity providers.

## License
MIT
