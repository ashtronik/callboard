import { expect, it } from 'vitest'
import { askAgainIn, walletFor, type TradingWith, type Wallets } from '../tradingWallet'

const has = (over: Partial<Wallets> = {}): Wallets => ({ me: false, unknown: false, external: false, guest: false, ...over })
it.each<[string, TradingWith | null, Partial<Wallets>, TradingWith | null]>([
  ['the chosen wallet', 'guest', { me: true, guest: true }, 'guest'],
  ['the account first when nothing was chosen', null, { me: true, external: true, guest: true }, 'app'],
  ['a connected wallet before a guest one', null, { external: true, guest: true }, 'external'],
  ['another wallet when the chosen one is gone', 'external', { guest: true }, 'guest'],
  ['the guest wallet once somebody really signed out', 'app', { guest: true }, 'guest'],
  ['no wallet while the account could not be checked', 'app', { unknown: true, guest: true, external: true }, null],
  ['a guest wallet somebody chose, whatever the account says', 'guest', { unknown: true, guest: true }, 'guest'],
  ['nothing when there is nothing', null, {}, null],
])('pays from %s', (_name, preferred, wallets, expected) => { expect(walletFor(preferred, has(wallets))).toBe(expected) })

it('asks again sooner at first, and never stops', () => {
  expect([1, 2, 3, 4, 50].map(askAgainIn)).toEqual([2_000, 4_000, 8_000, 15_000, 15_000])
})
