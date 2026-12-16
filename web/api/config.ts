// Public client configuration (no secrets).
import { json, handle } from '../server/http'
import { chain } from '../server/env'

export const GET = handle(async () =>
  json(
    { googleClientId: process.env.GOOGLE_CLIENT_ID ?? '', accounts: chain.accounts, network: 'testnet' },
    { headers: { 'cache-control': 'public, max-age=300' } },
  ),
)
