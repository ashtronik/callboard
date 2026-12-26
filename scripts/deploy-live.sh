#!/usr/bin/env bash
# Deploy the live-bets contract to testnet, fill its reserve with test dollars
# and add its id to deployments/testnet.json. Touches no other contract.
set -euo pipefail
cd "$(dirname "$0")/.."
ADMIN=${ADMIN_KEY:-callboard-admin}
RESERVE=${RESERVE:-1000000000000} # 100,000 tUSD (7 decimals)
FEE_BPS=200                       # 2% of each trade
MAX_BET=1000000000                # 100 tUSD
MAX_LOSS=20000000000              # 2,000 tUSD on one bet

ADMIN_ADDR=$(stellar keys address "$ADMIN")
TUSD=$(python3 -c "import json; print(json.load(open('deployments/testnet.json'))['tusd'])")
read -r OPERATOR PRICE_KEY < <(node scripts/live-keys.mjs)
curl -sf "https://friendbot.stellar.org?addr=$OPERATOR" >/dev/null || echo "operator already funded"

stellar contract build --package live
LIVE=$(stellar contract deploy --wasm target/wasm32v1-none/release/live.wasm \
  --source "$ADMIN" --network testnet -- \
  --admin "$ADMIN_ADDR" --operator "$OPERATOR" --token "$TUSD" --price_key "$PRICE_KEY" \
  --fee_bps "$FEE_BPS" --max_bet "$MAX_BET" --max_loss "$MAX_LOSS")
stellar contract invoke --id "$TUSD" --source "$ADMIN" --network testnet -- \
  mint --to "$LIVE" --amount "$RESERVE" >/dev/null
python3 - "$LIVE" <<'PY'
import json, sys
p = 'deployments/testnet.json'
d = json.load(open(p))
d['live'] = sys.argv[1]
json.dump(d, open(p, 'w'), indent=2)
open(p, 'a').write('\n')
PY
echo "live: $LIVE"
