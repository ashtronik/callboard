// Proof that a user controls an external Stellar wallet (SEP-10 style).
// The server builds a challenge transaction with the wallet as source and
// sequence 0, so it can never be submitted to the network. The wallet signs
// it; the server checks the signature against the wallet's public key and a
// short-lived token that binds the challenge to the signed-in user.
import { Buffer } from 'node:buffer'
import { randomBytes } from 'node:crypto'
import { Account, Keypair, Operation, StrKey, TransactionBuilder } from '@stellar/stellar-sdk'
import { SignJWT, jwtVerify } from 'jose'
import { chain, env } from './env.js'
import { HttpError } from './http.js'

const TTL = 300 // seconds

const key = () => new TextEncoder().encode(`link:${env.sessionSecret}`)

export async function createChallenge(address: string, uid: string) {
  if (!StrKey.isValidEd25519PublicKey(address)) throw new HttpError(400, 'That is not a Stellar account address.')
  const now = Math.floor(Date.now() / 1000)
  const tx = new TransactionBuilder(new Account(address, '-1'), {
    fee: '100',
    networkPassphrase: chain.networkPassphrase,
    timebounds: { minTime: now, maxTime: now + TTL },
  })
    .addOperation(Operation.manageData({ name: 'Callboard wallet link', value: randomBytes(48).toString('base64') }))
    .build()
  const hash = Buffer.from(tx.hash()).toString('hex')
  const token = await new SignJWT({ addr: address, uid, h: hash })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime(`${TTL}s`)
    .sign(key())
  return { xdr: tx.toXDR(), token, networkPassphrase: chain.networkPassphrase }
}

/** Returns the verified wallet address, or throws. */
export async function verifyChallenge(signedXdr: string, token: string, uid: string): Promise<string> {
  let claims: { addr: string; uid: string; h: string }
  try {
    ;({ payload: claims } = (await jwtVerify(token, key(), { algorithms: ['HS256'] })) as unknown as { payload: typeof claims })
  } catch {
    throw new HttpError(400, 'The link request expired. Start again.')
  }
  if (claims.uid !== uid) throw new HttpError(403, 'This link request belongs to another session.')
  let tx
  try {
    tx = TransactionBuilder.fromXDR(signedXdr, chain.networkPassphrase)
  } catch {
    throw new HttpError(400, 'The wallet returned an unreadable signature.')
  }
  const hash = Buffer.from(tx.hash())
  if (hash.toString('hex') !== claims.h) throw new HttpError(400, 'The signed request does not match the challenge.')
  const kp = Keypair.fromPublicKey(claims.addr)
  const hint = Buffer.from(kp.signatureHint())
  const ok = tx.signatures.some((s) => Buffer.from(s.hint.toBytes()).equals(hint) && kp.verify(hash, s.signature))
  if (!ok) throw new HttpError(400, 'The signature is not from that wallet.')
  return claims.addr
}
