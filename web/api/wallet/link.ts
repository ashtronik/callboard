// Link an external wallet after verifying the signed challenge.
import { Buffer } from 'node:buffer'
import { handle, json, readJson, requireSameOrigin, HttpError } from '../../server/http.js'
import { requireSession } from '../../server/session.js'
import { verifyChallenge } from '../../server/link.js'
import { accountsAs, contractError } from '../../server/chain.js'
import { adminKeypair } from '../../server/keys.js'
import { sendTx } from '../../server/send.js'

export const POST = handle(async (req) => {
  requireSameOrigin(req)
  const s = await requireSession(req)
  const { signedXdr, token } = await readJson<{ signedXdr?: string; token?: string }>(req)
  if (!signedXdr || !token) throw new HttpError(400, 'Missing signed challenge.')
  const address = await verifyChallenge(signedXdr, token, s.uid)
  try {
    await sendTx(() => accountsAs(adminKeypair()).link_wallet({ user: Buffer.from(s.uid, 'hex'), wallet: address }))
  } catch (e) {
    const c = contractError(e)
    if (c === 4) throw new HttpError(409, 'This wallet is already linked to a Callboard account.')
    if (c === 5) throw new HttpError(409, 'You can link up to 5 wallets.')
    throw e
  }
  return json({ ok: true, wallet: address })
})
