#!/usr/bin/env bash
# Deploy the account registry to testnet and add its id to deployments/testnet.json.
set -euo pipefail
cd "$(dirname "$0")/.."
ADMIN=${ADMIN_KEY:-callboard-admin}
ADMIN_ADDR=$(stellar keys address "$ADMIN")
stellar contract build --package accounts
ACCOUNTS=$(stellar contract deploy --wasm target/wasm32v1-none/release/accounts.wasm \
  --source "$ADMIN" --network testnet -- --admin "$ADMIN_ADDR")
python3 - "$ACCOUNTS" <<'PY'
import json, sys
p = 'deployments/testnet.json'
d = json.load(open(p))
d['accounts'] = sys.argv[1]
json.dump(d, open(p, 'w'), indent=2)
open(p, 'a').write('\n')
PY
echo "accounts: $ACCOUNTS"
