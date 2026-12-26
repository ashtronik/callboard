import { beforeEach, describe, expect, it, vi } from 'vitest'

const list = vi.hoisted(() => ({ listPlayers: vi.fn(), listMatch: vi.fn(), listMatches: vi.fn(), listNames: vi.fn(), livePrice: vi.fn(), betsOf: vi.fn() }))
const settle = vi.hoisted(() => vi.fn(async () => ({ paid: 0 })))
vi.mock('../list', async (original) => ({ ...(await original<typeof import('../list')>()), ...list }))
vi.mock('../settle', () => ({ settle }))
const people = vi.hoisted(() => ({ latest: vi.fn(), latestOn: vi.fn(), readRecords: vi.fn() }))
vi.mock('../history', () => ({ latest: people.latest, latestOn: people.latestOn }))
vi.mock('../record', () => ({ readRecords: people.readRecords }))
const { GET } = await import('../../api/live')
const { readMatchId } = await import('../list')

const get = (query: string) => GET(new Request(`https://callboard.test/api/live${query}`))
beforeEach(() => { vi.clearAllMocks() })

describe('asking for player bets', () => {
  it('shares the answer until its prices are too old, and says how old they are', async () => {
    const at = Date.now() - 60_000
    list.listPlayers.mockResolvedValue({ bets: [{ id: 7n }], pricesDown: false, at, until: Date.now() + 7_200_000 })
    const res = await get('?players=EPL:401878737')
    expect(res.headers.get('cache-control')).toContain('s-maxage=7200,')
    expect(await res.json()).toEqual({ bets: [{ id: '7' }], pricesDown: false, at })
    expect(list.listPlayers).toHaveBeenCalledWith('EPL:401878737')
  })
  it.each(['?players=EPL:1&x=1', '?x=1&players=EPL:1', '?players=%45PL:1', '?players=EPL%3A1&x=1', '?players=EPL:1&players=EPL:1'])(
    'refuses %s, which would get past the shared answer', async (query) => {
      expect((await get(query)).status).toBe(400)
      expect(list.listPlayers).not.toHaveBeenCalled()
    })
})

describe('asking who plays', () => {
  it('shares the names for hours, or a minute when a squad is missing', async () => {
    const teams = { 'EPL:359': [['1', 'Bukayo Saka']] }
    list.listNames.mockResolvedValueOnce({ teams, missing: false }).mockResolvedValueOnce({ teams, missing: true })
    const res = await get('?names')
    expect(res.headers.get('cache-control')).toContain('s-maxage=10800,')
    expect(await res.json()).toEqual({ teams, missing: false, at: expect.any(Number) })
    expect((await get('?names')).headers.get('cache-control')).toContain('s-maxage=60,')
  })
  it('refuses another spelling', async () => {
    expect((await get('?names=1')).status).toBe(400)
    expect(list.listNames).not.toHaveBeenCalled()
  })
})

it('settles for one spelling only', async () => {
  expect((await get('?settle')).status).toBe(200)
  expect((await get('?settle=1')).status).toBe(400)
  expect(settle).toHaveBeenCalledTimes(1)
})

describe('asking what people did', () => {
  it('shares the list of everyone, and keeps one person\'s list out of the shared answers', async () => {
    people.latest.mockResolvedValue([{ id: 7n, amount: 5n }])
    const all = await get('?history')
    expect(all.headers.get('cache-control')).toContain('s-maxage=15,')
    expect(await all.json()).toMatchObject({ entries: [{ id: '7', amount: '5' }], at: expect.any(Number) })
    expect(people.latest).toHaveBeenLastCalledWith(100, undefined)
    const one = await get('?history=GABC')
    expect(one.headers.get('cache-control') ?? '').not.toContain('s-maxage')
    expect(people.latest).toHaveBeenLastCalledWith(100, 'GABC')
  })
  it('shares what happened on one match, for one spelling of a real match only', async () => {
    people.latestOn.mockResolvedValue([{ id: 7n, amount: 5n }])
    const res = await get('?trades=EPL:401878737')
    expect(res.headers.get('cache-control')).toContain('s-maxage=15,')
    expect(await res.json()).toMatchObject({ entries: [{ id: '7', amount: '5' }] })
    expect(people.latestOn).toHaveBeenCalledWith('EPL:401878737', 25)
    expect((await get('?trades=EPL:401878737&x=1')).status).toBe(400)
    expect((await get('?trades=XYZ:1')).status).toBe(404)
    expect((await get('?trades=')).status).toBe(404)
    expect(people.latestOn).toHaveBeenCalledTimes(1)
  })
  it('shares the track records', async () => {
    people.readRecords.mockResolvedValue({ people: [{ who: 'GABC', spent: 5n }], bet: 12n })
    const res = await get('?record')
    expect(res.headers.get('cache-control')).toContain('s-maxage=60,')
    expect(await res.json()).toEqual({ people: [{ who: 'GABC', spent: '5' }], bet: '12', at: expect.any(Number) })
  })
})

it.each([['?x=1', 400], ['?', 200], ['?record&x=1', 400], ['?record=1', 400], ['?history&x=1', 400], ['?match=EPL:1&x=1', 404], ['?match=%45PL:1', 404], ['?match=EPL%3A1&x=1', 404], ['?match=EPL%253A1', 404], ['?match=EPL:1', 200]])(
  'keeps %s from getting past the shared answer', async (query, status) => {
    list.listMatches.mockResolvedValue([])
    list.listMatch.mockImplementation(async (id: string) => { readMatchId(id); return { pricesDown: false } })
    people.readRecords.mockResolvedValue({ people: [], bet: 0n })
    people.latest.mockResolvedValue([])
    expect((await get(query)).status).toBe(status)
  })

// Our own pages ask for "EPL:1". Vercel hands that to the server as "EPL%3A1", so both must work.
it.each(['EPL:1', 'EPL%3A1'])('answers our own pages when a match is spelled %s', async (id) => {
  list.listPlayers.mockResolvedValue({ bets: [], pricesDown: false, at: 0, until: Date.now() + 60_000 })
  list.listMatch.mockResolvedValue({ pricesDown: false })
  people.latestOn.mockResolvedValue([])
  for (const word of ['match', 'players', 'trades']) expect((await get(`?${word}=${id}`)).status, word).toBe(200)
  expect(list.listPlayers).toHaveBeenCalledWith('EPL:1')
  expect(list.listMatch).toHaveBeenCalledWith('EPL:1')
  expect(people.latestOn).toHaveBeenCalledWith('EPL:1', 25)
})
