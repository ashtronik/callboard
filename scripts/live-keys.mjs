// Makes the two keys the live contract needs, once, and keeps them in
// web/.env.local (never committed). Prints only their public halves.
//   LIVE_PRICE_SECRET     signs prices
//   LIVE_OPERATOR_SECRET  opens, pauses and calls bets
import { appendFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { loadEnvFile } from 'node:process'

const env = new URL('../web/.env.local', import.meta.url)
const { Keypair } = createRequire(new URL('../web/package.json', import.meta.url))('@stellar/stellar-sdk')

if (existsSync(env)) loadEnvFile(env)
const key = (name) => {
  if (!process.env[name]) {
    process.env[name] = Keypair.random().secret()
    appendFileSync(env, `\n${name}=${process.env[name]}\n`, { mode: 0o600 })
  }
  return Keypair.fromSecret(process.env[name])
}
const operator = key('LIVE_OPERATOR_SECRET')
const price = key('LIVE_PRICE_SECRET')
console.log(operator.publicKey(), Buffer.from(price.rawPublicKey()).toString('hex'))
