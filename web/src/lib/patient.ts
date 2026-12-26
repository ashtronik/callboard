// Reading from Stellar while it is busy. Used by the site and by its server.
import { rpc } from '@stellar/stellar-sdk'

/** What Stellar's server answers when too many are asking at once. */
const QUEUE_FULL = -32004
/** Pauses before asking again; it is busy for moments at a time. */
const PAUSES = [300, 700, 1_500, 3_000]

/** Asks again when Stellar is too busy to answer. A simulation changes nothing, so repeating it is safe. */
export class PatientServer extends rpc.Server {
  override async simulateTransaction(...question: Parameters<rpc.Server['simulateTransaction']>) {
    for (const pause of PAUSES) {
      try {
        return await super.simulateTransaction(...question)
      } catch (e) {
        if ((e as { code?: number } | null)?.code !== QUEUE_FULL) throw e
        await new Promise((r) => setTimeout(r, pause))
      }
    }
    return super.simulateTransaction(...question)
  }
}
