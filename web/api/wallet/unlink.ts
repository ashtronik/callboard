import { Buffer } from 'node:buffer'
import { handle, json, readJson, requireSameOrigin, HttpError } from '../../server/http'
import { requireSession } from '../../server/session'
import { accountsAs, contractError, sendTx } from '../../server/chain'
import { adminKeypair } from '../../server/keys'

export const POST = handle(async (req) => {
  requireSameOrigin(req)
  const s = await requireSession(req)
  const { address } = await readJson<{ address?: string }>(req)
  if (!address) throw new HttpError(400, 'Missing wallet address.')
  try {
    await sendTx(() => accountsAs(adminKeypair()).unlink_wallet({ user: Buffer.from(s.uid, 'hex'), wallet: address }))
  } catch (e) {
    if (contractError(e) === 6) throw new HttpError(404, 'That wallet is not linked to your account.')
    throw e
  }
  return json({ ok: true })
})
