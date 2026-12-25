// Network + contract config. Defaults come from deployments/testnet.json
// (written by scripts/deploy.sh); VITE_* env vars can override any value.
import deployment from '../../../deployments/testnet.json'

const env = import.meta.env

export const config = {
  network: 'testnet' as const,
  rpcUrl: env.VITE_RPC_URL ?? deployment.rpcUrl,
  networkPassphrase: env.VITE_NETWORK_PASSPHRASE ?? deployment.networkPassphrase,
  callboardId: env.VITE_CALLBOARD_ID ?? deployment.callboard,
  liveId: env.VITE_LIVE_ID ?? deployment.live,
  tusdId: env.VITE_TUSD_ID ?? deployment.tusd,
  friendbotUrl: env.VITE_FRIENDBOT_URL ?? 'https://friendbot.stellar.org',
  explorer: 'https://stellar.expert/explorer/testnet',
}
