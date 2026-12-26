// Server configuration. Secrets come only from environment variables
// (Vercel project settings in production, web/.env.local in development).
import deployment from '../../deployments/testnet.json' with { type: 'json' }

function required(name: string): string {
  const v = process.env[name]
  if (!v) throw new Error(`Missing environment variable ${name}`)
  return v
}

export const env = {
  get googleClientId() { return required('GOOGLE_CLIENT_ID') },
  /** HS256 key for session cookies. */
  get sessionSecret() { return required('SESSION_SECRET') },
  /** Master secret app-wallet keys are derived from (testnet only). */
  get appWalletMaster() { return required('APP_WALLET_MASTER') },
  /** Pepper that turns a sign-in identity into an opaque user id. */
  get userIdPepper() { return required('USER_ID_PEPPER') },
  /** Testnet admin key: registry writes and the one-time starting balance. */
  get adminSecret() { return required('ADMIN_SECRET') },
  /** Signs prices for live bets; the contract knows its public half. */
  get livePriceSecret() { return required('LIVE_PRICE_SECRET') },
  /** Opens, pauses and calls live bets. */
  get liveOperatorSecret() { return required('LIVE_OPERATOR_SECRET') },
  get production() { return process.env.VERCEL_ENV === 'production' },
}

export const chain = {
  rpcUrl: process.env.RPC_URL ?? deployment.rpcUrl,
  networkPassphrase: deployment.networkPassphrase,
  callboard: deployment.callboard,
  tusd: deployment.tusd,
  /** LIVE_CONTRACT points at an earlier deployment, to finish paying its bets. */
  live: process.env.LIVE_CONTRACT ?? deployment.live,
  accounts: (deployment as { accounts?: string }).accounts ?? '',
  friendbot: 'https://friendbot.stellar.org',
}

/** One-time starting balance for a new account: 1,000 tUSD (7 decimals). */
export const STARTING_BALANCE = 1_000n * 10_000_000n
