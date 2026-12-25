import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readPick, type PlayerBet } from '../bets'
import { around, fetchPlayerOffer, fetchPlayerOffers, keepBack, maxAge, readPlayerOffers, twoOrMore, type OddsEvent } from '../bookmakers'
import type { Match } from '../match'
import type { Player } from '../players'
import { forget } from '../remember'

const NOW = Date.parse('2026-12-26T09:00:00Z')
const HOUR = 3_600_000
const team = (id: string, name: string, short = name) => ({ id, name, short, letters: '', logo: '', color: '', score: 0 })
const epl: Match = {
  league: 'EPL', eventId: '401', kickoff: (NOW + 6 * HOUR) / 1000, state: 'pre', finished: false, closing: false, detail: '', reds: 0, corners: 0,
  home: team('1', 'Fulham'), away: team('2', 'Brighton & Hove Albion', 'Brighton'),
}
const nba: Match = { ...epl, league: 'NBA', eventId: '402', home: team('3', 'Boston Celtics', 'Celtics'), away: team('4', 'Miami Heat', 'Heat') }
const player = (id: string, name: string, side: 'home' | 'away' = 'home'): Player => ({ id, name, team: side, shirt: '', photo: '' })
const muniz = player('10', 'Rodrigo Muniz'), welbeck = player('20', 'Danny Welbeck', 'away'), tatum = player('30', 'Jayson Tatum')
const people = [muniz, welbeck, tatum]

type Q = [name: string, who: string, price: number, point?: number]
const at = new Date(NOW).toISOString()
const book = (key: string, market: string, quotes: Q[], last_update = at) =>
  ({ key, markets: [{ key: market, last_update, outcomes: quotes.map(([name, description, price, point]) => ({ name, description, price, point })) }] })
const GOALS = 'player_goal_scorer_anytime', SHOTS = 'player_shots_on_target', POINTS = 'player_points'
const scorer = (prices: Record<string, number>, who = 'Rodrigo Muniz'): OddsEvent =>
  ({ bookmakers: Object.entries(prices).map(([k, p]) => book(k, GOALS, [['Yes', who, p]])) })
const goals = (e: OddsEvent) => readPlayerOffers(epl, 'goals', e, people, NOW)
const mid = (o: { yes: { buy: bigint; sell: bigint } }) => Number(o.yes.buy + o.yes.sell) / 200

describe('taking the bookmakers’ profit out', () => {
  it('turns a bookmaker’s 50% to score into about 39%', () => {
    const [one, two] = goals(scorer({ a: 2, b: 2, c: 2 }))
    expect(one.pick).toBe('player-10-goals-0.5')
    expect(mid(one)).toBeCloseTo(39, 0)
    expect(two.pick).toBe('player-10-goals-1.5')
    // The count people see beside the price: 0 says it was worked out, not quoted.
    expect([one.books, two.books]).toEqual([3, 0])
    expect(two.question).toBe('Rodrigo Muniz to score 2 or more v Brighton')
  })
  it('uses the middle bookmaker, so one odd price changes nothing', () =>
    expect(goals(scorer({ a: 2, b: 2, c: 50 }))[0].yes).toEqual(goals(scorer({ a: 2, b: 2, c: 2 }))[0].yes))
  it('needs three bookmakers for a scorer, and never counts an exchange', () => {
    expect(goals(scorer({ a: 2, b: 2 }))).toEqual([])
    expect(goals(scorer({ a: 2, b: 2, betfair_ex_uk: 2, matchbook: 2 }))).toEqual([])
  })
  it('works out two or more goals from the chance of one', () => {
    // An average of half a goal a match: 39.3% score, 9.0% score twice.
    expect(twoOrMore(1 - Math.exp(-0.5))).toBeCloseTo(0.0902, 4)
  })
  it('joins two spellings of one player', () =>
    expect(goals({ bookmakers: [...scorer({ a: 2, b: 2 }).bookmakers!, ...scorer({ c: 2 }, 'Rodrigo Muniz Carvalho').bookmakers!] })).toHaveLength(2))
  it('drops a bookmaker that gives one player two prices', () => {
    const twice = book('c', GOALS, [['Yes', 'Rodrigo Muniz', 2], ['Yes', 'Rodrigo Muniz Carvalho', 5]])
    expect(goals({ bookmakers: [...scorer({ a: 2, b: 2 }).bookmakers!, twice] })).toEqual([])
  })
  it('leaves more room around a price only one bookmaker gives', () => {
    const gap = (o: { yes: { buy: bigint; sell: bigint } }) => Number(o.yes.buy - o.yes.sell)
    const shots = { bookmakers: [book('williamhill', SHOTS, [['Over', 'Danny Welbeck', 1.75, 0.5]])] }
    const [alone] = readPlayerOffers(epl, 'shots', shots, people, NOW), [agreed] = goals(scorer({ a: 2, b: 2, c: 2 }))
    expect(mid(alone)).toBeCloseTo(mid(agreed), -1)
    expect(gap(alone)).toBeGreaterThan(gap(agreed))
  })
  it('leaves out names nobody in the match has', () => expect(goals(scorer({ a: 2, b: 2, c: 2 }, 'Lionel Messi'))).toEqual([]))
  it('leaves out old prices, and prices with no time on them', () => {
    const old = (when: string) => goals({ bookmakers: ['a', 'b', 'c'].map((k) => book(k, GOALS, [['Yes', 'Rodrigo Muniz', 2]], when)) })
    expect(old(new Date(NOW - 29 * 60_000).toISOString())).toHaveLength(2)
    expect(old(new Date(NOW - 31 * 60_000).toISOString())).toEqual([])
    expect(old('')).toEqual([])
  })
  it('ignores broken prices', () => {
    for (const p of [0, 1, -3, NaN, '2' as unknown as number]) expect(goals(scorer({ a: 2, b: 2, c: p }))).toEqual([])
  })
  it('reads William Hill’s "Over 1" shots as two or more', () => {
    const e = { bookmakers: [book('williamhill', SHOTS, [['Over', 'Danny Welbeck', 1.5, 0.5], ['Over', 'Danny Welbeck', 3, 1], ['Over', 'Danny Welbeck', 6, 2]])] }
    expect(readPlayerOffers(epl, 'shots', e, people, NOW).map((o) => o.question)).toEqual([
      'Danny Welbeck to have a shot on target v Fulham', 'Danny Welbeck to have 2 or more shots on target v Fulham',
    ])
  })
})

describe('basketball lines', () => {
  const quote = (key: string, line: number, over: number, under: number) => book(key, POINTS, [['Over', 'Jayson Tatum', over, line], ['Under', 'Jayson Tatum', under, line]])
  const read = (...bookmakers: ReturnType<typeof book>[]) => readPlayerOffers(nba, 'points', { bookmakers }, people, NOW)
  it('takes the exact profit out, because both sides are quoted', () => {
    const [o] = read(quote('a', 28.5, 1.9, 1.9), quote('b', 28.5, 1.8, 1.8), quote('c', 28.5, 1.95, 1.95))
    expect(o.question).toBe('Jayson Tatum over 28.5 points v Heat')
    expect(mid(o)).toBe(50)
  })
  it('offers the line most bookmakers quote', () => {
    const list = read(quote('a', 28.5, 1.9, 1.9), quote('b', 28.5, 1.9, 1.9), quote('c', 28.5, 1.9, 1.9), quote('d', 28.5, 1.9, 1.9),
      quote('e', 27.5, 1.9, 1.9), quote('f', 27.5, 1.9, 1.9), quote('g', 27.5, 1.9, 1.9))
    expect(list.map((o) => o.pick)).toEqual(['player-30-points-28.5'])
  })
  it('needs three bookmakers on the same line, each with both sides', () => {
    expect(read(quote('a', 28.5, 1.9, 1.9), quote('b', 28.5, 1.9, 1.9), quote('c', 27.5, 1.9, 1.9))).toEqual([])
    expect(read(quote('a', 28.5, 1.9, 1.9), quote('b', 28.5, 1.9, 1.9), book('c', POINTS, [['Over', 'Jayson Tatum', 1.9, 28.5]]))).toEqual([])
  })
  it('skips whole-number lines, which can end level', () =>
    expect(read(quote('a', 28, 1.9, 1.9), quote('b', 28, 1.9, 1.9), quote('c', 28, 1.9, 1.9))).toEqual([]))
})

describe('our two prices', () => {
  it('always costs at least 1 tUSD to buy both sides, and never pays to go round', () => {
    for (let p = 0.05; p <= 0.95; p += 0.01) for (const sure of [true, false]) {
      const { yes, no } = around(p, sure)!
      expect(yes.buy + no.buy).toBeGreaterThan(10_000n)
      expect(yes.sell).toBeLessThan(yes.buy)
      expect(no.sell).toBeLessThan(no.buy)
      expect(yes.sell).toBeGreaterThan(0n)
      expect(yes.buy).toBeLessThan(10_000n)
      expect(Number(yes.buy)).toBeGreaterThan(p * 10_000)
      expect(Number(yes.sell)).toBeLessThan(p * 10_000)
    }
  })
  it('is wider when only one bookmaker prices the bet', () => {
    const gap = (sure: boolean) => { const { yes } = around(0.4, sure)!; return yes.buy - yes.sell }
    expect(gap(false)).toBeGreaterThan(gap(true))
  })
  it('offers nothing nearly certain', () => {
    for (const p of [0, 0.049, 0.951, 1, NaN]) expect(around(p, true)).toBeNull()
  })
})

describe('making the credits last', () => {
  it('keeps back an even share of the month, less a burst of 100', () => {
    expect(keepBack(Date.parse('2027-01-01T00:00:00Z'))).toBe(400)
    expect(keepBack(Date.parse('2027-01-16T12:00:00Z'))).toBe(150)
    expect(keepBack(Date.parse('2027-01-31T00:00:00Z'))).toBe(0)
  })
  it('asks for fresher prices near the start, and fresher still to buy', () => {
    expect([20, 6, 1].map((h) => maxAge(h * HOUR, false) / HOUR)).toEqual([6, 3, 1])
    expect([20, 6, 1].map((h) => maxAge(h * HOUR, true) / 60_000)).toEqual([60, 60, 10])
  })

  /** Pretends to be The Odds API and ESPN, and counts what is spent. */
  let left = 400, spent: string[] = [], price = 2, fail = false, listed = { home: 'Fulham', start: epl.kickoff }
  const answer = (body: unknown) => Response.json(body, { headers: { 'x-requests-remaining': String(left) } })
  const pretend = async (input: unknown) => {
    const url = new URL(String(input))
    if (url.hostname === 'site.api.espn.com') return Response.json({ athletes: url.pathname.includes('/1/') ? [{ id: '10', displayName: 'Rodrigo Muniz' }] : [{ id: '20', displayName: 'Danny Welbeck' }] })
    expect(url.hostname).toBe('api.the-odds-api.com')
    if (url.pathname === '/v4/sports') return answer([])
    if (url.pathname.endsWith('/events')) return answer([{ id: 'abc', home_team: listed.home, away_team: 'Brighton and Hove Albion', commence_time: new Date(listed.start * 1000).toISOString() }])
    if (fail) return new Response('', { status: 500 })
    const market = url.searchParams.get('markets')!
    expect(market.split(',')).toHaveLength(1)
    expect(url.searchParams.get('regions')).toBe('uk')
    spent.push(market); left--
    const last = new Date().toISOString()
    return answer(market === GOALS ? { bookmakers: ['a', 'b', 'c'].map((k) => book(k, GOALS, [['Yes', 'Rodrigo Muniz', price]], last)) } : {})
  }
  const bet = readPick('player-10-goals-0.5', 'EPL') as PlayerBet
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW })
    vi.stubEnv('ODDS_API_KEY', 'secret-key')
    vi.stubGlobal('fetch', vi.fn(pretend))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    left = 400; spent = []; price = 2; fail = false; listed = { home: 'Fulham', start: epl.kickoff }
    for (const s of ['goals', 'assists', 'shots', 'cards']) forget(`odds:EPL:401:${s}`)
    for (const k of ['odds:left', 'odds:events:EPL', 'squad:EPL:1:home', 'squad:EPL:2:away']) forget(k)
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

  it('spends one credit per kind of bet, then shares the answer', async () => {
    const first = await fetchPlayerOffers(epl)
    expect(first.offers.map((o) => o.pick)).toEqual(['player-10-goals-0.5', 'player-10-goals-1.5'])
    expect(first.offers[0].player).toMatchObject({ id: '10', team: 'home' })
    expect(spent).toHaveLength(4)
    vi.advanceTimersByTime(2 * HOUR)
    await Promise.all([fetchPlayerOffers(epl), fetchPlayerOffers(epl)])
    expect(spent).toHaveLength(4)
  })
  it('says how old its prices are, and until when they may be shown', async () => {
    expect(await fetchPlayerOffers(epl)).toMatchObject({ at: NOW, until: NOW + 3 * HOUR })
    vi.advanceTimersByTime(HOUR)
    await fetchPlayerOffer(epl, bet) // one kind is newer now, the others are not
    vi.advanceTimersByTime(HOUR)
    expect(await fetchPlayerOffers(epl)).toMatchObject({ at: NOW, until: NOW + 3 * HOUR })
    const soon = { ...epl, eventId: '403', kickoff: (Date.now() + HOUR / 2) / 1000 }
    expect((await fetchPlayerOffers(soon)).until).toBe(soon.kickoff * 1000)
    const far = { ...epl, kickoff: (Date.now() + 50 * HOUR) / 1000 }
    expect((await fetchPlayerOffers(far)).until).toBe(Date.now() + 2 * HOUR)
  })
  it('buys at a fresh price, for one credit', async () => {
    await fetchPlayerOffers(epl)
    price = 4
    vi.advanceTimersByTime(61 * 60_000)
    const offer = await fetchPlayerOffer(epl, bet)
    expect(spent).toHaveLength(5)
    expect(mid(offer)).toBeCloseTo(15.5, 0)
    expect(offer.at).toBe(NOW + 61 * 60_000)
    await fetchPlayerOffer(epl, bet)
    expect(spent).toHaveLength(5)
  })
  it('spends nothing once the month’s share is used', async () => {
    left = keepBack(NOW)
    expect(await fetchPlayerOffers(epl)).toMatchObject({ offers: [], missing: true })
    await expect(fetchPlayerOffer(epl, bet)).rejects.toMatchObject({ code: 'no_price' })
    expect(spent).toEqual([])
  })
  it('spends nothing on matches far away or started', async () => {
    const far = { ...epl, kickoff: (NOW + 49 * HOUR) / 1000 }
    listed.start = far.kickoff
    const started = { ...epl, state: 'in' as const }, late = { ...epl, kickoff: NOW / 1000 - 1 }
    for (const m of [far, started]) expect((await fetchPlayerOffers(m)).offers).toEqual([])
    await expect(fetchPlayerOffer(far, bet)).rejects.toMatchObject({ code: 'no_price' })
    for (const m of [started, late]) await expect(fetchPlayerOffer(m, bet)).rejects.toMatchObject({ code: 'started' })
    expect(spent).toEqual([])
  })
  it.each<[string, Partial<typeof listed>]>([['other teams', { home: 'Leeds' }], ['another day', { start: epl.kickoff + 24 * 3600 }]])(
    'never uses the prices of %s', async (_n, other) => {
      Object.assign(listed, other)
      expect((await fetchPlayerOffers(epl)).offers).toEqual([])
      expect(spent).toEqual([])
    })
  it('refuses a bet nobody prices', async () =>
    expect(fetchPlayerOffer(epl, readPick('player-20-goals-0.5', 'EPL') as PlayerBet)).rejects.toMatchObject({ code: 'no_price' }))
  it('never writes the key to the log, and tries again after a failure', async () => {
    fail = true
    expect(await fetchPlayerOffers(epl)).toMatchObject({ offers: [], missing: true })
    expect(JSON.stringify(vi.mocked(console.error).mock.calls.map((c) => c.map(String)))).not.toContain('secret-key')
    fail = false
    expect((await fetchPlayerOffers(epl)).missing).toBe(false)
  })
})
