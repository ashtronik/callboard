import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LiveBet } from '../../src/contracts/live'
import { OPEN_IN_PLAY } from '../../src/lib/liveRules'
import { readMatch } from '../match'
import { readOffers } from '../offers'
import recorded from './fixtures/markets.json'

const chain = vi.hoisted(() => ({ find: vi.fn(), count: vi.fn(async () => ({ result: 1n })), bets: vi.fn(async (): Promise<unknown> => ({ result: [] })), open: vi.fn(), balance: vi.fn(), fetchMatch: vi.fn(), fetchMatches: vi.fn(), fetchSquad: vi.fn(), fetchOffers: vi.fn(), fetchPrice: vi.fn(), fetchPlayerOffers: vi.fn(), fetchPlayerOffer: vi.fn() }))
vi.mock('../chain', async (original) => ({
  ...(await original<typeof import('../chain')>()),
  liveReader: () => ({ find: chain.find, count: chain.count, bets: chain.bets }), liveAs: () => ({ open: chain.open }), tusdBalance: chain.balance,
}))
vi.mock('../env', async (original) => {
  const { Keypair } = await import('@stellar/stellar-sdk')
  return { ...(await original<typeof import('../env')>()), env: { liveOperatorSecret: Keypair.random().secret() } }
})
vi.mock('../send', () => ({ server: {}, sendTx: async (build: () => Promise<{ result: bigint }>) => ({ result: (await build()).result, hash: 'abc' }) }))
vi.mock('../match', async (original) => ({ ...(await original<typeof import('../match')>()), fetchMatch: chain.fetchMatch, fetchMatches: chain.fetchMatches }))
vi.mock('../players', async (original) => ({ ...(await original<typeof import('../players')>()), fetchSquad: chain.fetchSquad }))
vi.mock('../offers', async (original) => ({ ...(await original<typeof import('../offers')>()), fetchOffers: chain.fetchOffers }))
vi.mock('../price', async (original) => ({ ...(await original<typeof import('../price')>()), fetchPrice: chain.fetchPrice }))
vi.mock('../bookmakers', () => ({ fetchPlayerOffers: chain.fetchPlayerOffers, fetchPlayerOffer: chain.fetchPlayerOffer }))
const { joinBets, listMatch, listNames, listPlayers, livePrice, playersFor, readMatchId } = await import('../list')
const { forget } = await import('../remember')
const { openBet } = await import('../liveOps')

const villa = readMatch('EPL', recorded.epl.match)!
const offers = readOffers(recorded.epl.markets, villa)
const KEY = 'EPL:401878737:goals-2.5:epl-ast-lee-2026-12-26-total-2pt5'
const opened = (over: Partial<LiveBet> = {}): LiveBet => ({
  id: 7n, key: KEY, question: 'Aston Villa v Leeds: over 2.5 goals', status: { tag: 'Open', values: undefined as unknown as void },
  round: 0, hold: 600n, refund_after: 0n, yes: 50n, no: 20n, cost: 30n, holders: 2, ...over,
} as LiveBet)

const SAKA = 'player-4240-goals-0.5'
const saka = { pick: SAKA, group: 'To score', label: 'Bukayo Saka to score', question: 'Bukayo Saka to score v Leeds', player: { id: '4240', name: 'Bukayo Saka' }, books: 13, yes: { buy: 3200n, sell: 2700n }, no: { buy: 7300n, sell: 6800n } }

// The code for football during play is kept working for the day it is switched on.
OPEN_IN_PLAY.EPL = true

describe('a match with its bets', () => {
  it('shows what people already hold beside the real price', () => {
    const bets = joinBets(villa, offers, [opened()])
    expect(bets).toHaveLength(offers.length)
    expect(bets.find((b) => b.pick === 'goals-2.5')).toMatchObject({ id: 7n, status: 'open', shares: { yes: 50n, no: 20n }, price: { yes: { buy: 5200n } } })
    expect(bets.find((b) => b.pick === 'home')).toMatchObject({ id: null, status: 'open' })
  })
  it('never prices a bet that is paused or called', () => {
    const paused = joinBets(villa, offers, [opened({ status: { tag: 'Paused', values: undefined } as never })])
    expect(paused.find((b) => b.id === 7n)).toMatchObject({ status: 'paused', price: null })
    const called = joinBets(villa, offers, [opened({ status: { tag: 'Called', values: [{ tag: 'No', values: undefined }, 5n] } as never })])
    expect(called.find((b) => b.id === 7n)).toMatchObject({ status: 'No', price: null })
  })
  it('keeps a bet people hold when its price is gone', () => {
    expect(joinBets(villa, [], [opened()])).toMatchObject([{ id: 7n, label: 'Over 2.5 goals', group: 'Goals', price: null }])
  })
  it('ignores other matches and unreadable bets', () => {
    expect(joinBets(villa, [], [opened({ key: KEY.replace('401878737', '1') }), opened({ key: 'old format' })])).toEqual([])
  })
  it.each(['', 'EPL', 'EPL:', 'epl:1', 'XXX:1', 'EPL:1:2', 'EPL:../1'])('refuses %o as a match', (id) => expect(() => readMatchId(id)).toThrow('No such match.'))
})

describe('one match for its page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    forget('chain-bets')
    chain.fetchMatch.mockResolvedValue({ ...villa, kickoff: Date.now() / 1000 + 3_600 })
    chain.fetchOffers.mockResolvedValue(offers)
  })
  it('has its bets and prices', async () => {
    expect(await listMatch('EPL:401878737')).toMatchObject({ id: 'EPL:401878737', pricesDown: false, bets: { length: offers.length } })
  })
  it('says when prices could not be read, instead of showing no bets', async () => {
    chain.fetchOffers.mockRejectedValue(new Error('coinstats 500'))
    chain.bets.mockResolvedValueOnce({ result: [opened()] })
    expect(await listMatch('EPL:401878737')).toMatchObject({ pricesDown: true, bets: [{ id: 7n, price: null }] })
  })
  it.each([['in', -3_600], ['pre', -1]])('keeps its prices during play (%s, %i)', async (state, away) => {
    chain.fetchMatch.mockResolvedValue({ ...villa, state, kickoff: Date.now() / 1000 + away })
    expect((await listMatch('EPL:401878737')).bets).toHaveLength(offers.length)
  })
  // Measured on Thunder at Timberwolves, Dec 26, 2026: the list said 73¢ while the market was at 63¢.
  it('prices who wins from its own market during play, not from the older list', async () => {
    chain.fetchMatch.mockResolvedValue({ ...villa, state: 'in', kickoff: Date.now() / 1000 - 3_600 })
    const now = { yes: { buy: 6300n, sell: 6200n }, no: { buy: 3800n, sell: 3700n }, at: Date.now() }
    chain.fetchPrice.mockResolvedValue(now)
    const { bets } = await listMatch('EPL:401878737')
    for (const pick of ['home', 'draw', 'away']) expect(bets.find((b) => b.pick === pick)?.price).toEqual({ yes: now.yes, no: now.no })
    expect(bets.find((b) => b.pick === 'goals-2.5')?.price).toMatchObject({ yes: { buy: 5200n } })
    expect(chain.fetchPrice).toHaveBeenCalledTimes(3)
  })
  it('shows no price for who wins when that market cannot be read during play', async () => {
    chain.fetchMatch.mockResolvedValue({ ...villa, state: 'in', kickoff: Date.now() / 1000 - 3_600 })
    chain.fetchPrice.mockRejectedValue(new Error('no price'))
    const { bets } = await listMatch('EPL:401878737')
    expect(bets).toHaveLength(offers.length)
    expect(bets.find((b) => b.pick === 'home')?.price).toBeNull()
  })
  it('does not ask again before the match, when the list is right', async () => {
    await listMatch('EPL:401878737')
    expect(chain.fetchPrice).not.toHaveBeenCalled()
  })
  it('offers nothing once it is over', async () => {
    chain.fetchMatch.mockResolvedValue({ ...villa, state: 'post', kickoff: Date.now() / 1000 - 7_200 })
    expect(await listMatch('EPL:401878737')).toMatchObject({ pricesDown: false, bets: [] })
    expect(chain.fetchOffers).not.toHaveBeenCalled()
  })
  it('still shows prices when Stellar does not answer', async () => {
    chain.bets.mockRejectedValueOnce(new Error('timed out'))
    expect((await listMatch('EPL:401878737')).bets).toHaveLength(offers.length)
  })
})

describe('the player bets of a match', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    forget('chain-bets')
    chain.fetchMatch.mockResolvedValue({ ...villa, kickoff: Date.now() / 1000 + 3_600 })
    chain.fetchPlayerOffers.mockResolvedValue({ offers: [saka], missing: false, at: 1, until: 2 })
  })
  it('come with the player, and nothing but player bets', async () => {
    chain.bets.mockResolvedValueOnce({ result: [opened(), opened({ id: 8n, key: `EPL:401878737:${SAKA}:bookmakers`, question: saka.question })] })
    expect(await listPlayers('EPL:401878737')).toMatchObject({ pricesDown: false, at: 1, until: 2, bets: [{ id: 8n, pick: SAKA, player: { name: 'Bukayo Saka' }, books: 13, price: { yes: { buy: 3200n } } }] })
  })
  it.each([
    ['a price good for 3 hours', false, 3 * 3_600_000, 10_800],
    ['more than 6 hours', false, 30 * 3_600_000, 21_600],
    ['a match that just started', false, -5_000, 60],
    ['a kind of bet that could not be read', true, 3 * 3_600_000, 300],
  ])('are shared for as long as they may be shown: %s', (_n, down, ms, seconds) => expect(playersFor(down, ms)).toBe(seconds))
  it('keep the player\'s name when their price is gone', () => {
    const [bet] = joinBets(villa, [], [opened({ key: `EPL:401878737:${SAKA}:bookmakers`, question: saka.question })])
    expect(bet).toMatchObject({ label: 'Bukayo Saka to score', group: 'To score', price: null })
  })
  it.each([['in', 3_600], ['pre', -1]])('close at kick-off by either clock (%s, %i)', async (state, away) => {
    chain.fetchMatch.mockResolvedValue({ ...villa, state, kickoff: Date.now() / 1000 + away })
    chain.find.mockResolvedValue({ result: 0n })
    await expect(livePrice('EPL:401878737', SAKA)).rejects.toMatchObject({ code: 'started' })
    await expect(openBet('EPL', '401878737', SAKA)).rejects.toMatchObject({ code: 'started' })
    expect(chain.fetchPlayerOffer).not.toHaveBeenCalled()
    expect(chain.open).not.toHaveBeenCalled()
  })
  it('and match bets are neither priced nor opened in the last minutes of a game', async () => {
    chain.fetchMatch.mockResolvedValue({ ...villa, state: 'in', closing: true })
    chain.find.mockResolvedValue({ result: 0n })
    await expect(livePrice('EPL:401878737', 'goals-2.5')).rejects.toMatchObject({ code: 'closing' })
    await expect(openBet('EPL', '401878737', 'goals-2.5')).rejects.toMatchObject({ code: 'closing' })
    expect(chain.open).not.toHaveBeenCalled()
  })
  it('get their price from bookmakers, never from the market', async () => {
    chain.fetchPlayerOffer.mockResolvedValue(saka)
    expect(await livePrice('EPL:401878737', SAKA)).toMatchObject({ yes: { buy: 3200n } })
    expect(chain.fetchPrice).not.toHaveBeenCalled()
  })
})

describe('the names of everyone who plays', () => {
  const match = { ...villa, home: { ...villa.home, id: '362' }, away: { ...villa.away, id: '357' } }
  beforeEach(() => {
    vi.clearAllMocks()
    chain.fetchMatches.mockImplementation(async (league: string) => (league === 'EPL' ? [match, { ...match, eventId: '2' }, { ...match, eventId: '3', state: 'post', home: { ...match.home, id: '999' } }] : []))
    chain.fetchSquad.mockImplementation(async (_: string, id: string) => [{ id: `${id}1`, name: `Player of ${id}`, shirt: '9', photo: '' }])
  })
  it('reads each team once, and leaves out matches that are over', async () => {
    expect(await listNames()).toEqual({ teams: { 'EPL:362': [['3621', 'Player of 362']], 'EPL:357': [['3571', 'Player of 357']] }, missing: false })
    expect(chain.fetchSquad).toHaveBeenCalledTimes(2)
  })
  it('says so when a squad could not be read, and still gives the others', async () => {
    chain.fetchSquad.mockRejectedValueOnce(new Error('espn: 500'))
    const names = await listNames()
    expect(names.missing).toBe(true)
    expect(Object.keys(names.teams)).toEqual(['EPL:357'])
  })
})

describe('opening a bet for its first buyer', () => {
  const buyer = { who: 'G...', amount: 5n }
  beforeEach(() => {
    vi.clearAllMocks()
    // The day before the match, whenever these tests run.
    vi.useFakeTimers({ toFake: ['Date'], now: (villa.kickoff - 24 * 3_600) * 1_000 })
    chain.fetchMatch.mockResolvedValue(villa)
    chain.fetchOffers.mockResolvedValue(offers)
    chain.fetchPrice.mockResolvedValue({})
    chain.find.mockResolvedValue({ result: 0n })
    chain.open.mockResolvedValue({ result: 9n })
    chain.balance.mockResolvedValue(5n)
  })
  afterEach(() => { vi.useRealTimers() })
  it('opens it once, with our wording and the market it came from', async () => {
    expect(await openBet('EPL', '401878737', 'goals-2.5', buyer)).toEqual({ id: 9n, hash: 'abc' })
    expect(chain.open).toHaveBeenCalledWith({ question: 'Aston Villa v Leeds: over 2.5 goals', key: KEY, hold: 600n, refund_after: BigInt(villa.kickoff + 48 * 3600) })
  })
  it('opens one during play', async () => {
    chain.fetchMatch.mockResolvedValue({ ...villa, state: 'in' })
    expect((await openBet('EPL', '401878737', 'goals-2.5', buyer)).id).toBe(9n)
  })
  it('gives corners a longer check before paying', async () => {
    await openBet('EPL', '401878737', 'corners-9.5')
    expect(chain.open.mock.calls[0][0]).toMatchObject({ hold: 3600n })
  })
  it('opens a player bet with the bookmakers as its source and a longer check', async () => {
    chain.fetchPlayerOffer.mockResolvedValue(saka)
    await openBet('EPL', '401878737', SAKA, buyer)
    expect(chain.open).toHaveBeenCalledWith(expect.objectContaining({ question: 'Bukayo Saka to score v Leeds', key: `EPL:401878737:${SAKA}:bookmakers`, hold: 3600n }))
    expect(chain.fetchOffers).not.toHaveBeenCalled()
  })
  it('never opens a player bet nobody prices', async () => {
    chain.fetchPlayerOffer.mockRejectedValue(Object.assign(new Error('gone'), { code: 'no_price' }))
    await expect(openBet('EPL', '401878737', SAKA, buyer)).rejects.toMatchObject({ code: 'no_price' })
    expect(chain.open).not.toHaveBeenCalled()
  })
  it('uses the one already open', async () => {
    chain.find.mockResolvedValue({ result: 7n })
    expect((await openBet('EPL', '401878737', 'goals-2.5', buyer)).id).toBe(7n)
    expect(chain.open).not.toHaveBeenCalled()
  })
  it('uses the other person\'s when two people open it at once', async () => {
    chain.find.mockResolvedValueOnce({ result: 0n }).mockResolvedValue({ result: 8n })
    chain.open.mockRejectedValue(new Error('HostError: Error(Contract, #113)'))
    expect((await openBet('EPL', '401878737', 'goals-2.5', buyer)).id).toBe(8n)
  })
  it.each([
    ['someone who cannot pay', () => chain.balance.mockResolvedValue(4n), 'low_balance'],
    ['a match that is over', () => chain.fetchMatch.mockResolvedValue({ ...villa, state: 'post' }), 'started'],
    ['a bet nobody prices', () => chain.fetchOffers.mockResolvedValue([]), 'no_price'],
    ['a price that is gone now', () => chain.fetchPrice.mockRejectedValue(Object.assign(new Error('gone'), { code: 'no_price' })), 'no_price'],
  ])('never opens one for %s', async (_who, change, code) => {
    change()
    await expect(openBet('EPL', '401878737', 'goals-2.5', buyer)).rejects.toMatchObject({ code })
    expect(chain.open).not.toHaveBeenCalled()
  })
})
