// Rules for live bets that the page and the server must agree on.

/** Every league with bets, and its sport. */
export const SPORT = { EPL: 'football', LAL: 'football', SEA: 'football', ELC: 'football', FL1: 'football', NBA: 'basketball', NFL: 'American football' } as const
export type League = keyof typeof SPORT
export const isFootball = (l: League) => SPORT[l] === 'football'
/** One bet covers both teams: "No" on the home team is the away team. There is no draw to bet on. */
export const isTwoWay = (l: League) => !isFootball(l)

/**
 * Which leagues can be bet on while a match is played. Football stays off until
 * we have measured, in real matches, how fast prices follow a goal.
 */
export const OPEN_IN_PLAY: Record<League, boolean> = { EPL: false, LAL: false, SEA: false, ELC: false, FL1: false, NBA: true, NFL: false }

/** The most money in one bet: 100 tUSD, with 7 decimals. The contract has the same limit. */
export const MAX_BET = 1_000_000_000n

/** Before kick-off a price may move this much against somebody: 1¢ a share. */
const MOST_BEFORE = 100n
/** During play prices move all the time, so a little more: 3¢ a share. */
const MOST_DURING = 300n

/**
 * The worst price somebody can get after pressing on `seen`, in hundredths of
 * a cent. Never more than 1¢ or 3¢ a share away, and never so far that they
 * get back over 5% less: at 10¢ a share, 3¢ would cost almost a quarter of the prize.
 * A better price has no limit.
 */
export function worstPrice(buy: boolean, seen: bigint, live: boolean): bigint {
  const most = live ? MOST_DURING : MOST_BEFORE
  const cents = buy ? seen + most : seen - most
  // What comes back is money / price for a buyer, shares x price for a seller.
  const share = buy ? (seen * 20n) / 19n : (seen * 19n + 19n) / 20n
  if (buy) return cents < share ? cents : share
  return cents > share ? cents : share
}

/** Our server signs a price for this many milliseconds after the press, no longer. */
export const SIGN_WITHIN = 50_000
/** A price signed for a Google account works this many seconds. */
export const APP_LIFE = 20
/** So this long after the press a bet has gone through, or never will. The last 10 s are for Stellar to show it. */
export const SETTLED_AFTER = SIGN_WITHIN + APP_LIFE * 1000 + 10_000

/** What the live contract says when it refuses, in plain words. */
export const LIVE_ERRORS: Record<number, [status: number, message: string, code: string]> = {
  3: [409, "You don't have enough tUSD for this bet.", 'low_balance'],
  101: [404, 'No such bet.', 'not_found'],
  103: [409, 'This bet is closed.', 'closed'],
  104: [409, 'That price ran out. Try again.', 'price_expired'],
  105: [409, 'The match just changed, so that price was cancelled. Try again.', 'price_cancelled'],
  106: [409, 'This bet was already placed.', 'already_placed'],
  107: [409, 'This bet is too big for us to cover right now. Try a smaller amount.', 'reserve_full'],
  108: [409, 'This side is full right now. Try a smaller amount.', 'side_full'],
  109: [400, 'The most you can bet at once is 100 tUSD.', 'too_big'],
  110: [409, "You don't have that many shares to sell.", 'few_shares'],
}
