import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ownPriced, withPrices,
  byDay, chanceOf, clockGap, inPhase, kindsOf, loadMatch, loadMatches, loadNames, moneyFor, phaseOf, sharesFor, sidesOf, stateOf, topOf, tabsOf, withPlayers,
  type Bet, type Match, type Team,
} from '../bets'
import { OPEN_IN_PLAY } from '../liveRules'

const KICKOFF = 1_798_300_800 // Sat Dec 26, 2026, 16:00 UTC
const BEFORE = (KICKOFF - 3600) * 1000
const DURING = (KICKOFF + 3600) * 1000

const team = (short: string): Team => ({ id: '1', name: `${short} FC`, short, letters: 'ABC', logo: '', color: '', score: 0 })
const priced = (yes: number, no: number): Bet['price'] => ({ yes: { buy: BigInt(yes), sell: BigInt(yes - 200) }, no: { buy: BigInt(no), sell: BigInt(no - 200) } })
const bet = (pick: string, group: string, over: Partial<Bet> = {}): Bet => ({
  pick, group, label: pick, question: pick, id: null, status: 'open', shares: { yes: 0n, no: 0n }, price: priced(5_100, 5_100), ...over,
})
const match = (over: Partial<Match> = {}): Match => ({
  id: 'EPL:1', league: 'EPL', eventId: '1', home: team('Arsenal'), away: team('Chelsea'), kickoff: KICKOFF, state: 'pre', finished: false, closing: false,
  detail: '', reds: 0, corners: 0, bets: [], pricesDown: false, ...over,
})

describe('when a match is on', () => {
  it('starts by the clock on a page loaded before kick-off', () => {
    expect(phaseOf(match(), KICKOFF * 1000 - 1)).toBe('upcoming')
    expect(phaseOf(match(), KICKOFF * 1000)).toBe('live')
  })
  it('follows the score source when a match starts early or is over', () => {
    expect(phaseOf(match({ state: 'in' }), BEFORE)).toBe('live')
    expect(phaseOf(match({ state: 'post', finished: true }), DURING)).toBe('finished')
    expect(phaseOf(match({ state: 'post' }), BEFORE)).toBe('finished')
  })
})

describe('what can be done with a bet', () => {
  beforeEach(() => { OPEN_IN_PLAY.EPL = true })
  it('closes every football bet at kick-off while football is not bet on during play, and leaves basketball open', () => {
    OPEN_IN_PLAY.EPL = false
    expect(stateOf(match(), home, at(BEFORE), BEFORE)).toBe('open')
    expect(stateOf(match(), home, KICKOFF * 1000 - 1, KICKOFF * 1000 - 1)).toBe('open')
    expect(stateOf(match(), home, KICKOFF * 1000, KICKOFF * 1000)).toBe('closed')
    expect(stateOf(match({ state: 'in' }), home, at(DURING), DURING)).toBe('closed')
    expect(stateOf(match({ state: 'in', league: 'NBA' }), home, at(DURING), DURING)).toBe('open')
  })
  const home = bet('home', 'Result'), scorer = bet('player-7-goals-0.5', 'To score')
  const at = (now: number) => now - 1_000

  it('is open before and during a match, but player bets close at kick-off', () => {
    expect(stateOf(match(), home, at(BEFORE), BEFORE)).toBe('open')
    expect(stateOf(match(), scorer, at(BEFORE), BEFORE)).toBe('open')
    expect(stateOf(match({ state: 'in' }), home, at(DURING), DURING)).toBe('open')
    expect(stateOf(match({ state: 'in' }), scorer, at(DURING), DURING)).toBe('closed')
    // A page left open: nothing new was loaded, only the clock moved on.
    expect(stateOf(match(), scorer, at(BEFORE), KICKOFF * 1000)).toBe('closed')
  })
  it('never offers a match price over a minute old', () => {
    expect(stateOf(match(), home, BEFORE - 60_000, BEFORE)).toBe('open')
    expect(stateOf(match(), home, BEFORE - 60_001, BEFORE)).toBe('updating')
    expect(stateOf(match(), scorer, BEFORE - 3 * 3600_000, BEFORE)).toBe('open')
  })
  it('tells "could not read" from "no price"', () => {
    const none = { ...home, price: null }
    expect(stateOf(match(), none, at(BEFORE), BEFORE)).toBe('unpriced')
    expect(stateOf(match({ pricesDown: true }), none, at(BEFORE), BEFORE)).toBe('unreadable')
    // Player prices come from somewhere else, so match prices being down says nothing about them.
    expect(stateOf(match({ pricesDown: true }), { ...scorer, price: null }, at(BEFORE), BEFORE)).toBe('unpriced')
  })
  it('waits for the result after the end, or for the refund if it was called off', () => {
    expect(stateOf(match({ state: 'post', finished: true }), home, at(DURING), DURING)).toBe('waiting')
    expect(stateOf(match({ state: 'post', finished: true }), scorer, at(DURING), DURING)).toBe('waiting')
    expect(stateOf(match({ state: 'post' }), home, at(DURING), DURING)).toBe('off')
  })
  it('shows a result as soon as there is one, whatever the match says', () => {
    for (const status of ['Yes', 'No', 'Void'] as const) {
      expect(stateOf(match({ state: 'in' }), { ...scorer, status }, at(DURING), DURING)).toBe(status)
    }
  })
  it('closes in the last minutes of a basketball game, until there is a result', () => {
    const end = match({ league: 'NBA', state: 'in', closing: true })
    expect(stateOf(end, home, at(DURING), DURING)).toBe('closing')
    expect(stateOf(end, { ...home, price: null }, at(DURING), DURING)).toBe('closing')
    expect(stateOf({ ...end, state: 'post', finished: true }, home, at(DURING), DURING)).toBe('waiting')
    expect(stateOf(end, { ...home, status: 'Yes' }, at(DURING), DURING)).toBe('Yes')
  })
  it('shows a paused bet as paused', () => {
    expect(stateOf(match({ state: 'in' }), { ...home, status: 'paused', price: null }, at(DURING), DURING)).toBe('paused')
  })
})

describe('the bet a match page starts with', () => {
  const scorer = bet('player-7-goals-0.5', 'To score', { player: { id: '7', name: 'Bukayo Saka', team: 'home' } as Bet['player'] }), goals = bet('goals-2.5', 'Goals'), home = bet('home', 'Result')
  it('is who wins, else another bet on the match', () => {
    expect(topOf(match({ bets: [goals, home, scorer] }))?.bet.pick).toBe('home')
    expect(topOf(match({ bets: [scorer, goals] }))?.bet.pick).toBe('goals-2.5')
  })
  it('is never a player bet: it would change under a finger once the other prices arrive', () => expect(topOf(match({ bets: [scorer], pricesDown: true }))).toBeUndefined())
  it('is the side that won once it is decided', () => expect(topOf(match({ bets: [bet('home', 'Result', { status: 'No' }), bet('away', 'Result', { status: 'Yes' })] }))?.bet.pick).toBe('away'))
})

describe('joining the player bets', () => {
  const offered = bet('player-7-goals-0.5', 'To score', { label: 'Bukayo Saka to score', books: 9, price: priced(4_000, 6_300) })

  it('takes the price from one answer and what happened on Stellar from the other', () => {
    const opened = bet(offered.pick, 'To score', { id: 4n, shares: { yes: 5n, no: 0n }, price: null })
    const joined = withPlayers(match({ bets: [bet('home', 'Result'), opened] }), { bets: [offered], pricesDown: false })
    expect(joined.bets).toHaveLength(2)
    expect(joined.bets[1]).toEqual({ ...offered, id: 4n, shares: { yes: 5n, no: 0n } })
  })
  it('drops an old price once the bet is paused or decided', () => {
    for (const status of ['paused', 'Yes', 'Void'] as const) {
      const joined = withPlayers(match({ bets: [{ ...offered, status, price: null }] }), { bets: [offered], pricesDown: false })
      expect(joined.bets[0]).toMatchObject({ status, price: null })
    }
  })
  it('keeps a bet people hold when it has lost its price, and works without the second answer', () => {
    const held = bet('player-9-goals-0.5', 'To score', { id: 5n, price: null })
    const m = match({ bets: [held] })
    expect(withPlayers(m, { bets: [offered], pricesDown: false }).bets.map((b) => b.pick)).toEqual([held.pick, offered.pick])
    expect(withPlayers(m, null)).toBe(m)
  })
})

describe('prices', () => {
  it('shows the chance halfway between buying and selling, and No as the rest', () => {
    const b = bet('home', 'Result', { price: { yes: { buy: 5_200n, sell: 4_900n }, no: { buy: 5_100n, sell: 4_800n } } })
    expect([chanceOf(b), chanceOf(b, false)]).toEqual([51, 49])
    expect(chanceOf({ ...b, price: null })).toBeNull()
  })
  it('never calls an open bet certain or impossible', () => {
    const near = (yes: number) => bet('home', 'Result', { price: { yes: { buy: BigInt(yes), sell: BigInt(yes) }, no: { buy: 0n, sell: 0n } } })
    expect([chanceOf(near(10)), chanceOf(near(9_990)), chanceOf(near(9_990), false)]).toEqual([1, 99, 1])
  })
  it('works out money the way the contract did in real trades', () => {
    // From testnet, Dec 25, 2026: 5 tUSD at 51 cents, 5 at 50.
    expect(sharesFor(50_000_000n, 5_100n)).toBe(96_078_431n)
    expect(sharesFor(50_000_000n, 5_000n)).toBe(98_000_000n)
    expect(moneyFor(100n * 10_000_000n, 4_300n)).toBe(421_400_000n)
  })
})

describe('arranging', () => {
  it('lists home, draw and away in football, each as its own bet', () => {
    const m = match({ bets: [bet('away', 'Result'), bet('draw', 'Result'), bet('home', 'Result')] })
    expect(sidesOf(m).map((s) => [s.name, s.bet.pick, s.yes])).toEqual([['Arsenal', 'home', true], ['Draw', 'draw', true], ['Chelsea', 'away', true]])
  })
  it('makes the away team the No side of the one basketball bet', () => {
    const m = match({ league: 'NBA', bets: [bet('home', 'Result')] })
    expect(sidesOf(m).map((s) => [s.name, s.bet.pick, s.yes])).toEqual([['Arsenal', 'home', true], ['Chelsea', 'home', false]])
    expect(sidesOf(match())).toEqual([])
  })
  it('puts every other bet under one tab and leaves empty tabs out', () => {
    const m = match({ bets: [bet('home', 'Result'), bet('goals-2.5', 'Goals'), bet('both-score', 'Goals'), bet('player-7-cards-0.5', 'To be booked')] })
    expect(tabsOf(m).map((t) => [t.name, t.bets.length])).toEqual([['Players', 1], ['Goals', 2]])
  })
  it('groups football players by kind, the likeliest first', () => {
    const p = (id: number, line: string, yes: number) => bet(`player-${id}-${line}`, 'To score', { price: priced(yes, 10_200 - yes) })
    const kinds = kindsOf([p(1, 'cards-0.5', 3_000), p(2, 'goals-1.5', 900), p(3, 'goals-0.5', 2_000), p(4, 'goals-0.5', 4_000), p(5, 'shots-0.5', 6_000)], 'EPL')
    expect(kinds.map((k) => [k.name, k.bets.map((b) => b.pick.split('-')[1])])).toEqual([
      ['To score', ['4', '3']], ['2+ goals', ['2']], ['Shot on target', ['5']], ['Booked', ['1']],
    ])
  })
  it('groups basketball players by kind, the highest line first', () => {
    const p = (id: number, rest: string) => bet(`player-${id}-${rest}`, 'Player points')
    const kinds = kindsOf([p(1, 'assists-7.5'), p(2, 'points-9.5'), p(3, 'points-28.5')], 'NBA')
    expect(kinds.map((k) => [k.name, k.bets.map((b) => b.pick.split('-')[1])])).toEqual([['Points', ['3', '2']], ['Assists', ['1']]])
  })
  it('sorts each tab and lets finished matches go after a day', () => {
    const day = 86_400
    const list = [match({ id: 'b', kickoff: KICKOFF + day }), match({ id: 'a' }), match({ id: 'old', state: 'post', kickoff: KICKOFF - day - 7200 }), match({ id: 'new', state: 'post', kickoff: KICKOFF - 7200 })]
    expect(inPhase(list, 'upcoming', BEFORE).map((m) => m.id)).toEqual(['a', 'b'])
    expect(inPhase(list, 'finished', BEFORE).map((m) => m.id)).toEqual(['new'])
    expect(inPhase(list, 'live', DURING).map((m) => m.id)).toEqual(['a'])
  })
  it('splits days by the time zone of the person looking', () => {
    const late = match({ id: 'late', kickoff: KICKOFF + 7.5 * 3600 }) // 23:30 UTC
    expect(byDay([match(), late], 'UTC').map((d) => d.name)).toEqual(['Saturday, December 26'])
    expect(byDay([match(), late], 'Africa/Lagos').map((d) => d.name)).toEqual(['Saturday, December 26', 'Sunday, December 27'])
  })
})

describe('reading an answer', () => {
  afterEach(() => vi.unstubAllGlobals())
  const answer = (body: unknown, init?: ResponseInit) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), init)))
  it('reads the names of everyone who plays', async () => {
    const teams = { 'EPL:359': [['1', 'Bukayo Saka']] }
    answer({ teams, missing: true, at: 5 })
    expect(await loadNames()).toMatchObject({ data: { teams, missing: true }, at: 5 })
    expect(fetch).toHaveBeenCalledWith('/api/live?names', expect.anything())
  })

  it('works out the time from the server, counting how long the answer was kept', () => {
    const now = Date.parse('2026-12-25T17:00:00Z')
    const date = 'Fri, 25 Dec 2026 17:05:00 GMT'
    expect(clockGap(new Headers({ date }), now)).toBe(300_000)
    expect(clockGap(new Headers({ date, age: '13' }), now)).toBe(313_000)
    expect(clockGap(new Headers(), now)).toBe(0)
  })
  it('turns the numbers back into whole numbers', async () => {
    const sent = { ...match(), bets: [{ ...bet('home', 'Result'), id: '3', shares: { yes: '9007199254740993', no: '0' }, price: { yes: { buy: '5100', sell: '4900' }, no: { buy: '5100', sell: '4900' } } }] }
    answer({ matches: [sent], at: 5 })
    const { data, at } = await loadMatches()
    expect(at).toBe(5)
    expect(data[0].bets[0]).toMatchObject({ id: 3n, shares: { yes: 9_007_199_254_740_993n }, price: { yes: { buy: 5_100n } } })
  })
  it('passes on the server\'s reason, and has its own when there is none', async () => {
    answer({ error: 'No such match.', code: 'gone' }, { status: 404 })
    await expect(loadMatch('EPL:1')).rejects.toMatchObject({ message: 'No such match.', status: 404, code: 'gone' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 502 })))
    await expect(loadMatches()).rejects.toMatchObject({ message: 'Matches could not be loaded.', status: 502 })
  })
})

describe('a bet in play, priced on its own', () => {
  const nba = match({ league: 'NBA', state: 'in', bets: [bet('home', 'Result', { price: priced(7300, 2900) }), bet('points-224.5', 'Points', { price: priced(6500, 3700) })] })
  const now = { price: priced(6300, 3900), at: DURING }
  it('replaces only the price of that bet', () => {
    const [home, points] = withPrices(nba, { home: now }).bets
    expect(home.price).toEqual(now.price)
    expect(points.price?.yes.buy).toBe(6500n)
    expect(withPrices(nba, {})).toBe(nba)
  })
  it('shows no price when its market has none, and never prices a paused or decided bet', () => {
    expect(withPrices(nba, { home: { price: null, at: DURING } }).bets[0].price).toBeNull()
    for (const status of ['paused', 'Yes'] as const) {
      expect(withPrices(match({ league: 'NBA', bets: [bet('home', 'Result', { status, price: null })] }), { home: now }).bets[0].price).toBeNull()
    }
  })
  it('is only asked for while it can be bet on during play', () => {
    expect(ownPriced(nba, 'home', DURING)).toBe(true)
    expect(ownPriced(match({ league: 'NBA' }), 'home', BEFORE)).toBe(false)
    expect(ownPriced({ ...nba, closing: true }, 'home', DURING)).toBe(false)
    expect(ownPriced({ ...nba, state: 'post' }, 'home', DURING)).toBe(false)
    expect(ownPriced(nba, 'player-1-points-20.5', DURING)).toBe(false)
  })
  it('cannot be bought while its price is on the way', () => {
    expect(stateOf(nba, nba.bets[0], 0, DURING)).toBe('updating')
    expect(stateOf(nba, nba.bets[0], DURING - 61_000, DURING)).toBe('updating')
    expect(stateOf(nba, nba.bets[0], DURING - 20_000, DURING)).toBe('open')
  })
})
