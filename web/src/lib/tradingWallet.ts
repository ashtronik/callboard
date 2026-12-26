// Which wallet pays, and how long to wait before asking again who is signed in.

/** Which wallet trades: the account's app wallet, a connected wallet, or the guest wallet. */
export type TradingWith = 'app' | 'external' | 'guest'

/** `unknown`: the server has not said yet whether somebody is signed in. */
export interface Wallets { me: boolean; unknown: boolean; external: boolean; guest: boolean }

/**
 * The person's own choice while it is there, otherwise the best there is.
 * Someone who trades from their account must never pay from another wallet
 * only because the account could not be checked.
 */
export function walletFor(preferred: TradingWith | null, has: Wallets): TradingWith | null {
  if (preferred === 'app' && has.unknown) return null
  const there = { app: has.me, external: has.external, guest: has.guest }
  if (preferred && there[preferred]) return preferred
  return (['app', 'external', 'guest'] as const).find((t) => there[t]) ?? null
}

/** After this many failures the page says so, and stops looking as if it still loads. */
export const TELL_AFTER = 3
/** 2, 4, 8 and then every 15 seconds. */
export const askAgainIn = (failures: number) => Math.min(15_000, 1_000 * 2 ** failures)
