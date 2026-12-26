// What a person is told must be what happened, also when answers get lost.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../account'
import { config } from '../config'

const stellar = vi.hoisted(() => ({ used: vi.fn(), buy: vi.fn(), sell: vi.fn(), options: null as null | { signTransaction: (xdr: string) => Promise<unknown> } }))
vi.mock('../chain', () => ({ server: { getLedgerEntries: stellar.used } }))
vi.mock('../../contracts/live', () => ({ Client: class { buy = stellar.buy; sell = stellar.sell; constructor(o: never) { stellar.options = o } } }))
const { nonceOf, placeBet } = await import('../placeBet')
type Order = Parameters<typeof placeBet>[1]

const START = Date.parse('2026-12-26T13:00:00Z')
const WHO = 'GCJIPCKZFNMDRNTIFDSIG47HMJGZIVR4NEWIBVOVWKVKGBHEC3I4BZ4T'
const app = { kind: 'app', address: WHO } as const
const sign = vi.fn()
const own = { kind: 'external', address: WHO, local: { publicKey: WHO, signTransaction: sign } } as const
const order = (over: Partial<Order> = {}): Order => ({ match: 'EPL:1', pick: 'home', buy: true, yes: true, qty: 100_000_000n, seen: 5_000n, ahead: 0, ...over })
const answer = (body: unknown, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
const refused = (code: string, status = 409) => answer({ error: code, code }, status)
const http = vi.fn<(path: string, init: RequestInit) => Promise<Response>>()
const sent = (n = 0) => JSON.parse(String(http.mock.calls[n][1].body))
const found = { entries: [{}] }, nothing = { entries: [] }

// Hashing happens outside the fake clock. On a slow machine the clock would run out before it is done.
const digest = crypto.subtle.digest.bind(crypto.subtle)
let hashing: Promise<unknown> = Promise.resolve()
crypto.subtle.digest = (...a) => { const h = digest(...a); hashing = h; return h }

/** Winds the clock forward until it settles; gives the result or the refusal, and how long it took. */
async function run(work: () => Promise<unknown>) {
  let out: { value?: unknown; code?: string; message?: string } | null = null
  work().then((value) => { out = { value } }, (e) => { out = { code: e.code ?? String(e), message: e.message } })
  for (let i = 0; i < 200 && !out; i++) {
    await hashing
    await vi.advanceTimersByTimeAsync(1_000)
  }
  return { ...(out ?? { code: 'never ended' }) as { value?: unknown; code?: string; message?: string }, took: Date.now() - START }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ now: START })
  vi.stubGlobal('fetch', http)
  stellar.used.mockResolvedValue(nothing)
  sign.mockResolvedValue({ signedTxXdr: 'signed' })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('from a Google account', () => {
  it('asks for exactly what was pressed and gives the numbers back', async () => {
    http.mockImplementation(async () => answer({ ok: true, price: '5100', received: '192156862', hash: 'abc' }))
    expect((await run(() => placeBet(app, order({ bet: 9n })))).value).toEqual({ price: 5_100n, received: 192_156_862n, hash: 'abc' })
    // A purchase goes by match and pick: a number from an old page could be another bet.
    expect(sent()).toEqual({ action: 'buy', match: 'EPL:1', pick: 'home', yes: true, qty: '100000000', seen: '5000', request: expect.stringMatching(/^[\w-]{36}$/), before: START + 50_000 })
    expect(stellar.used).not.toHaveBeenCalled()
  })
  it('never sends a sale that does not say which bet it is', async () => {
    for (const who of [app, own]) expect(await run(() => placeBet(who, order({ buy: false, bet: undefined })))).toMatchObject({ code: 'no_bet', message: "Your shares are still loading, so nothing was sold. Try again in a few seconds." })
    expect(http).not.toHaveBeenCalled()
  })
  it('sends nothing and asks nobody when the device is offline', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    for (const who of [app, own]) expect(await run(() => placeBet(who, order()))).toMatchObject({ code: 'offline', message: 'You are offline, so nothing was sent.' })
    expect(http).not.toHaveBeenCalled()
    expect(stellar.used).not.toHaveBeenCalled()
    // Back online, the next press works: the refusal left no bet "on its way".
    vi.stubGlobal('navigator', { onLine: true })
    vi.setSystemTime(START)
    http.mockImplementation(async () => answer({ price: '5000', received: '1', hash: 'a' }))
    expect((await run(() => placeBet(app, order()))).value).toMatchObject({ received: 1n })
  })
  it('sets the deadline by the server\'s clock when this device\'s is wrong', async () => {
    http.mockImplementation(async () => answer({ price: '1', received: '1', hash: '' }))
    await run(() => placeBet(app, order({ ahead: -120_000.4 })))
    expect(sent().before).toBe(START - 120_000 + 50_000)
  })
  it('sells by the number of the bet', async () => {
    http.mockImplementation(async () => answer({ price: '4900', received: '1', hash: 'abc' }))
    await run(() => placeBet(app, order({ buy: false, yes: false, bet: 9n })))
    expect(sent()).toMatchObject({ action: 'sell', bet: '9', yes: false })
    expect(sent()).not.toHaveProperty('match')
  })
  it.each([['price_moved', 409], ['signed_out', 401], ['no_price', 503], ['busy', 503]])('passes on our own refusal %s at once', async (code, status) => {
    http.mockImplementation(async () => refused(code, status))
    expect(await run(() => placeBet(app, order()))).toMatchObject({ code, took: 1_000 })
    expect(stellar.used).not.toHaveBeenCalled()
  })
  it('passes on a refusal without a code', async () => {
    http.mockImplementation(async () => answer({ error: 'qty is invalid.' }, 400))
    expect((await run(() => placeBet(app, order()))).message).toBe('qty is invalid.')
  })
  it.each([
    ['the connection drops', () => http.mockRejectedValue(new TypeError('Failed to fetch'))],
    ['the server crashes', () => http.mockImplementation(async () => answer({ error: 'Something went wrong on our side. Try again.' }, 500))],
    ['the host gives up', () => http.mockImplementation(async () => answer('<html>', 504))],
    ['Stellar was slow to confirm', () => http.mockImplementation(async () => refused('unconfirmed', 504))],
    ['half an answer arrives', () => http.mockImplementation(async () => answer('{"price":'))],
  ])('looks on Stellar when %s', async (_name, broken) => {
    broken()
    stellar.used.mockResolvedValueOnce(nothing).mockResolvedValue(found)
    expect((await run(() => placeBet(app, order()))).value).toEqual({ price: null, received: null, hash: '' })
    broken()
    vi.setSystemTime(START)
    stellar.used.mockResolvedValue(nothing)
    const none = await run(() => placeBet(app, order()))
    expect(none.code).toBe('not_placed')
    // Not a second earlier: until then it could still go through.
    expect(none.took).toBeGreaterThanOrEqual(80_000)
    expect(none.took).toBeLessThan(90_000)
  })
  it('stops waiting for a silent server and looks on Stellar', async () => {
    vi.useRealTimers()
    const stop = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort(new Error('timeout')))
    http.mockImplementation(async (_p, init) => { init.signal!.throwIfAborted(); return answer({}) })
    stellar.used.mockResolvedValue(found)
    expect(await placeBet(app, order())).toEqual({ price: null, received: null, hash: '' })
    expect(stop).toHaveBeenCalledWith(75_000)
    stop.mockRestore()
  })
  it('counts "already placed" as placed', async () => {
    http.mockImplementation(async () => refused('already_placed'))
    stellar.used.mockResolvedValue(found)
    expect((await run(() => placeBet(app, order()))).value).toMatchObject({ price: null })
  })
  it('says so when Stellar cannot be asked either, and never guesses', async () => {
    http.mockRejectedValue(new TypeError('Failed to fetch'))
    stellar.used.mockRejectedValue(new Error('down'))
    expect((await run(() => placeBet(app, order()))).code).toBe('unconfirmed')
    vi.setSystemTime(START)
    stellar.used.mockReturnValue(new Promise(() => {}))
    expect((await run(() => placeBet(app, order()))).code).toBe('unconfirmed')
  })
  it('looks for the very number our server gives this press', async () => {
    // The server's own test checks this same number.
    expect(await nonceOf(WHO, 'a-request')).toBe(11895252878493504071n)
  })
  it('places one bet when the button is pressed twice, and is ready again after', async () => {
    http.mockImplementation(() => new Promise((r) => setTimeout(() => r(answer({ price: '1', received: '1', hash: '' })), 5_000)))
    const first = run(() => placeBet(app, order()))
    await expect(placeBet(app, order())).rejects.toMatchObject({ code: 'busy' })
    expect((await first).value).toBeTruthy()
    expect(http).toHaveBeenCalledTimes(1)
    http.mockImplementation(async () => refused('closed'))
    expect((await run(() => placeBet(app, order()))).code).toBe('closed')
    expect((await run(() => placeBet(app, order()))).code).toBe('closed')
  })
})

describe('from an outside wallet', () => {
  const until = START / 1000 + 45
  const quote = (over = {}) => ({ contract: config.liveId, who: WHO, id: '9', buy: true, yes: true, qty: '100000000', price: '5100', round: 2, until: String(until), nonce: '77', ...over })
  const offer = (over = {}) => http.mockImplementation(async () => answer({ ok: true, quote: quote(over), sig: 'ab'.repeat(64) }))
  /** A contract call that signs through the wallet, as the real one does. */
  const call = (then: () => unknown) => async () => ({ signAndSend: async () => { await stellar.options!.signTransaction('xdr'); return then() } })

  it('submits the signed price and gives the numbers back', async () => {
    offer()
    stellar.buy.mockImplementation(call(() => ({ result: 5n, sendTransactionResponse: { hash: 'h' } })))
    expect((await run(() => placeBet(own, order()))).value).toEqual({ price: 5_100n, received: 5n, hash: 'h' })
    expect(sent()).toMatchObject({ who: WHO, action: 'buy' })
    const [args, options] = stellar.buy.mock.calls[0]
    expect(args.quote).toEqual({ contract: config.liveId, who: WHO, id: 9n, buy: true, yes: true, qty: 100_000_000n, price: 5_100n, round: 2, until: BigInt(until), nonce: 77n })
    expect(args.sig).toHaveLength(64)
    expect(options.timeoutInSeconds).toBe(45)
  })
  it.each([
    ['another contract', { contract: config.callboardId }], ['another person', { who: 'GCKQPZH7B37MNB4B6BI4VYMSDY6RSDJHK3JALOQEZKTE7UNF3E2DDVNZ' }],
    ['the other side', { yes: false }], ['a sale', { buy: false }], ['more money', { qty: '100000001' }], ['a worse price', { price: '5101' }],
  ])('never asks the wallet to sign for %s', async (_name, over) => {
    offer(over)
    expect((await run(() => placeBet(own, order()))).code).toBe('wrong_quote')
    expect(stellar.buy).not.toHaveBeenCalled()
  })
  it('says nothing was spent when no price comes back', async () => {
    http.mockRejectedValue(new TypeError('Failed to fetch'))
    expect((await run(() => placeBet(own, order()))).code).toBe('no_answer')
    http.mockImplementation(async () => refused('account_only'))
    expect((await run(() => placeBet(own, order()))).code).toBe('account_only')
    expect(stellar.used).not.toHaveBeenCalled()
  })
  it('signs nothing when the answer is empty', async () => {
    http.mockImplementation(async () => answer({ ok: true }))
    expect((await run(() => placeBet(own, order()))).code).toBe('wrong_quote')
  })
  it('checks a sale the other way round, and which bet it is', async () => {
    const sale = order({ buy: false, bet: 9n })
    stellar.sell.mockImplementation(call(() => ({ result: 5n })))
    offer({ buy: false, price: '4900' })
    expect((await run(() => placeBet(own, sale))).value).toEqual({ price: 4_900n, received: 5n, hash: '' })
    for (const over of [{ buy: false, price: '4899' }, { buy: false, price: '4900', id: '8' }]) {
      offer(over)
      expect((await run(() => placeBet(own, sale))).code).toBe('wrong_quote')
    }
  })
  it('knows nothing was spent when the wallet never signed', async () => {
    offer()
    stellar.buy.mockImplementation(call(() => null))
    for (const [why, code] of [['User rejected the request', 'cancelled'], ['Extension crashed', 'not_signed']]) {
      sign.mockRejectedValueOnce(new Error(why))
      expect((await run(() => placeBet(own, order()))).code).toBe(code)
    }
    sign.mockRejectedValueOnce(new ApiError('Your wallet is not on Testnet.', 409, 'wrong_network'))
    expect((await run(() => placeBet(own, order()))).code).toBe('wrong_network')
    stellar.buy.mockRejectedValue(new Error(`Account not found: ${WHO}`))
    expect((await run(() => placeBet(own, order()))).code).toBe('no_account')
    expect(stellar.used).not.toHaveBeenCalled()
  })
  it('explains what the contract refused', async () => {
    offer()
    stellar.buy.mockRejectedValue(new Error('HostError: Error(Contract, #3)'))
    expect((await run(() => placeBet(own, order()))).code).toBe('low_balance')
  })
  it('looks on Stellar when it was signed but the answer got lost', async () => {
    offer()
    stellar.buy.mockImplementation(call(() => { throw new Error('timeout') }))
    stellar.used.mockResolvedValueOnce(nothing).mockResolvedValue(found)
    expect((await run(() => placeBet(own, order()))).value).toEqual({ price: null, received: null, hash: '' })
    vi.setSystemTime(START)
    stellar.used.mockResolvedValue(nothing)
    const none = await run(() => placeBet(own, order()))
    expect(none.code).toBe('not_placed')
    expect(none.took).toBeGreaterThan(55_000)
  })
})
