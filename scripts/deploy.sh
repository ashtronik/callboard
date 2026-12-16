#!/usr/bin/env bash
# Deploy tUSD + Callboard to Stellar testnet and write deployments/testnet.json.
# Usage: scripts/deploy.sh            (uses/creates the `callboard-admin` key)
set -euo pipefail
cd "$(dirname "$0")/.."

NETWORK=testnet
ADMIN=${ADMIN_KEY:-callboard-admin}
# Oracles on testnet (see README "Oracles").
REFLECTOR=CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63
REDSTONE=CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3

if ! stellar keys address "$ADMIN" >/dev/null 2>&1; then
  stellar keys generate "$ADMIN" --network "$NETWORK" --fund
fi
ADMIN_ADDR=$(stellar keys address "$ADMIN")
echo "admin: $ADMIN_ADDR"

stellar contract build

TUSD=$(stellar contract deploy --wasm target/wasm32v1-none/release/tusd.wasm \
  --source "$ADMIN" --network "$NETWORK" -- --admin "$ADMIN_ADDR")
echo "tusd: $TUSD"

CALLBOARD=$(stellar contract deploy --wasm target/wasm32v1-none/release/callboard.wasm \
  --source "$ADMIN" --network "$NETWORK" -- \
  --admin "$ADMIN_ADDR" --token "$TUSD" --reflector "$REFLECTOR" --redstone "$REDSTONE")
echo "callboard: $CALLBOARD"

cat > deployments/testnet.json <<JSON
{
  "network": "testnet",
  "rpcUrl": "https://soroban-testnet.stellar.org",
  "networkPassphrase": "Test SDF Network ; September 2015",
  "admin": "$ADMIN_ADDR",
  "tusd": "$TUSD",
  "callboard": "$CALLBOARD",
  "reflector": "$REFLECTOR",
  "redstone": "$REDSTONE",
  "deployedAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
}
JSON
echo "wrote deployments/testnet.json"
scripts/deploy-accounts.sh
