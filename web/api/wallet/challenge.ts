import { handle, json, readJson, requireSameOrigin, HttpError } from '../../server/http'
import { requireSession } from '../../server/session'
import { createChallenge } from '../../server/link'

export const POST = handle(async (req) => {
  requireSameOrigin(req)
  const s = await requireSession(req)
  const { address } = await readJson<{ address?: string }>(req)
  if (!address) throw new HttpError(400, 'Missing wallet address.')
  return json(await createChallenge(address, s.uid))
})
