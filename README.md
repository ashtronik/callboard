# Callboard

A prediction market on Stellar where anyone can open a market on sports, crypto, news or culture and earn a cut of every trade on it.

Built for Stellar Hacks: Full Orbit (DoraHacks, Dec 2026). Runs on Stellar **testnet** with a test dollar (tUSD) that has no value.

## Status
Work in progress, started Dec 16, 2026.

### What works today
- `contracts/tusd`: SEP-41 test dollar with a rate-limited faucet (`faucet`: 1,000 tUSD per account per hour). Tests: `cargo test -p tusd`.

### Not built yet
- `contracts/callboard`: markets, trading pool, creator fees, resolution.
- Web app, keeper, hosting.

## How to run
```bash
cargo test
```
