# Callboard

A prediction market on Stellar where anyone can open a market on sports, crypto, news or culture and earn a cut of every trade on it.

Built for Stellar Hacks: Full Orbit (DoraHacks, Dec 2026). Runs on Stellar **testnet** with a test dollar (tUSD) that has no value.

## Status
Work in progress, started Dec 16, 2026.

### What works today (testnet, Dec 16, 2026)
| Piece | What it does | Proof |
|---|---|---|
| `contracts/tusd` | SEP-41 test dollar, `faucet` gives 1,000 tUSD per account per hour | `cargo test -p tusd` (3 tests) |
| `contracts/callboard` | One contract for all markets: create with seed liquidity and opening odds, buy/sell YES/NO on a fixed-product pool, 2% fee (1% creator, 1% protocol), price markets settle from Reflector with a RedStone cross-check, event markets resolve by propose → dispute → council, redeem, creator fee claims | `cargo test -p callboard` (15 tests incl. stale/disagreeing oracle refusals and solvency) |

Deployed contracts (see `deployments/testnet.json`):
- tUSD: [`CCTS7QR6KCHDPORCAPGNATKPYLYE4AV645KF43OLZE3D7FPUXAL6I6RR`](https://stellar.expert/explorer/testnet/contract/CCTS7QR6KCHDPORCAPGNATKPYLYE4AV645KF43OLZE3D7FPUXAL6I6RR)
- Callboard: [`CCORRRSFBBDS2WBOYNBFYXRLVB5ENFJV5ZEL7J47YR5QLDGDO6XXPD6J`](https://stellar.expert/explorer/testnet/contract/CCORRRSFBBDS2WBOYNBFYXRLVB5ENFJV5ZEL7J47YR5QLDGDO6XXPD6J)

First transactions:
| Step | Tx |
|---|---|
| Faucet 1,000 tUSD | [ac0438ac…](https://stellar.expert/explorer/testnet/tx/ac0438ac6426b4dcc51baa4871685b733a55a511a8be7395251b9ba631848897) |
| Create market #1 (BTC above $43,900, 1,000 tUSD seed) | [9406e377…](https://stellar.expert/explorer/testnet/tx/9406e37705c84bdb40168d01ee0e9c5d21810c2d24cd7dbfe9b8d85ec96b551f) |
| Buy YES for 100 tUSD → 187.25 shares, YES 50% → 54.66%, creator earns 1 tUSD | [3b3428d4…](https://stellar.expert/explorer/testnet/tx/3b3428d4b2c80b1add732121aaf2cb85a7446de1b798f0c2aba373f4aa8a81cd) |

### Not built yet
- Web app, keeper (auto-created markets), hosting.
- Multi-outcome markets, outside liquidity providers, a multisig council (v1 council = one admin key).

## Oracles (testnet)
- Reflector (primary, SEP-40, 14 decimals): `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63`
- RedStone adapter (cross-check, 8 decimals): `CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3`
- Settle rule: Reflector price at the 5-minute slot of the close time; if RedStone has a reading from the 3 hours before close and it differs by more than 1%, settlement is refused. No Reflector reading → refused, and after 12h the market resolves Invalid (each share redeems 0.5 tUSD).

## How to run
Needs Rust (with `wasm32v1-none` target) and Stellar CLI 30.0.1.
```bash
cargo test              # all contract tests
scripts/deploy.sh       # deploy fresh contracts to testnet, writes deployments/testnet.json
```

## Security notes
Testnet only, not audited. The admin key can only rule disputed markets, change the bond and dispute window, and withdraw protocol fees; it cannot move user positions or market collateral.
