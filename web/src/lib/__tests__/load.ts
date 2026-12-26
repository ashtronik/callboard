import type { Load } from '../ask'
import { allBets, matches, playerBets } from './real'

/** What the server would answer that day. */
export const load: Load = {
  match: async (id) => { const m = matches.find((x) => x.id === id)!; return { ...m, bets: allBets(m) } },
  players: async (id) => playerBets(matches.find((x) => x.id === id)!),
  price: async (id, pick) => allBets(matches.find((x) => x.id === id)!).find((b) => b.pick === pick)?.price ?? null,
}
