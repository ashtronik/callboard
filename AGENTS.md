# Agent instructions

This is a Stellar smart-contract workspace (Soroban). Each contract is a workspace member under `contracts/<name>/`.

## Layout

- `Cargo.toml` — workspace root; contract crates inherit `soroban-sdk` from here
- `contracts/<name>/src/lib.rs` — contract implementation (`#![no_std]`)
- `contracts/<name>/src/test.rs` — host-side unit tests

## Build

From the workspace root:

```sh
stellar contract build
```

That compiles every `cdylib` member to WASM. Artifacts land in `target/wasm32v1-none/release/*.wasm`. Build one crate with `stellar contract build --package <name>`.

Do not substitute this with `cargo build --target wasm32v1-none`. `stellar contract build` applies the flags and metadata the network expects.

The `wasm32v1-none` Rust target must be installed (`rustup target add wasm32v1-none`). Rust 1.84 or newer is required for that target. Rust 1.82 and 1.83 cannot build contracts.

## Test

Host tests run with the normal Cargo test harness (not on-chain):

```sh
cargo test
```

A single crate: `cargo test -p <name>`.

## Deploy and invoke

On testnet, after a successful build:

```sh
stellar contract deploy \
  --wasm target/wasm32v1-none/release/<name>.wasm \
  --source-account <identity> \
  --network testnet \
  --alias <alias>

stellar contract invoke \
  --id <alias> \
  --network testnet \
  --source-account <identity> \
  -- <function> --<argument> <value>
```

`stellar contract invoke --id <id> -- -h` prints the generated CLI for a deployed contract.

## Further reading

- https://developers.stellar.org/docs/build/smart-contracts/overview
- https://github.com/stellar/soroban-examples

## Callboard specifics

- Contracts: `contracts/live` (match and player bets at signed prices), `contracts/callboard` (markets people open), `contracts/accounts` (sign-in registry), `contracts/tusd` (test dollar + faucet). After changing a contract interface, run `scripts/bindings.sh` so `web/src/contracts/*.ts` match.
- Deploy: `scripts/deploy.sh` deploys fresh tUSD, Callboard and Accounts contracts (testnet, key alias `callboard-admin`) and rewrites `deployments/testnet.json`, which the web app and keeper read. `scripts/deploy-live.sh` deploys only the live contract.
- Web: `cd web && npm install && npm run dev`; checks: `npm run typecheck && npm run lint && npm test && npm run build`.
- Server: `web/api` holds the routes, `web/server` the logic. Match bets start at `web/server/live.ts`, results and payouts at `web/server/settle.ts`.
- Keeper: `cd keeper && KEEPER_SECRET=... node keeper.mjs` (`DRY_RUN=1` previews). Never commit secrets.
