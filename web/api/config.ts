// Public client configuration (no secrets).
import { json, handle } from '../server/http.js'
import { chain } from '../server/env.js'

export const GET = handle(async () =>
  json(
    {
      googleClientId: process.env.GOOGLE_CLIENT_ID ?? '',
      accounts: chain.accounts,
      network: 'testnet',
      // Local-only test login (never on Vercel).
      devLogin: process.env.ALLOW_DEV_LOGIN === '1' && !process.env.VERCEL,
    },
    { headers: { 'cache-control': 'public, max-age=300' } },
  ),
)
