import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Load } from '../ask'
import { betReply, command, HELP, priceReply, type Known } from '../assist'
import type { Owned } from '../held'
import { allBets, markets, matches, names, NOW, playerBets } from './real'

beforeAll(() => { vi.stubEnv('TZ', 'Africa/Lagos') })
afterAll(() => { vi.unstubAllEnvs() })

const U = 10_000_000n
const owned: Owned[] = [
  { title: 'Aston Villa to beat Leeds', worth: 48_000_000n, sell: '/match/EPL:401878737?bet=home&sell=yes' },
  { title: 'Bukayo Saka to score v Crystal Palace', worth: 30_000_000n, sell: '/match/EPL:401878735?bet=player-1-goals-0.5&sell=yes' },
  { title: 'Will BTC be above $45,000 on Dec 31 at 20:00 UTC', worth: 20_000_000n, sell: '/m/200?sell=yes' },
  { title: 'Knicks to beat Spurs', worth: null, sell: null },
]
const known: Known = { matches, names, markets, owned, now: NOW, signedIn: true, balance: 1234n * U }
const load: Load = {
  match: async (id) => { const m = matches.find((x) => x.id === id)!; return { ...m, bets: allBets(m) } },
  players: async (id) => playerBets(matches.find((x) => x.id === id)!),
}
const say = (text: string, over: Partial<Known> = {}, l = load) => command(text, { ...known, ...over }, l)

describe('placing', () => {
  it('sets up a bet and leaves the last press to the person', async () => {
    const r = await say('10 on arsenal to beat fulham')
    expect(r.text).toBe('Arsenal to beat Fulham, for 10.00 tUSD. Check it, then press Buy yourself.')
    expect(r.buttons).toMatchObject([{ label: 'Check and buy', act: { kind: 'bet', amount: '10', bet: { title: 'Arsenal to beat Fulham', yes: true } } }])
  })
  it('asks how much when no amount, or one that can’t be used, was given', async () => {
    for (const text of ['arsenal to beat fulham', '0 on arsenal to beat fulham']) {
      const r = await say(text)
      expect(r.text).toBe('Arsenal to beat Fulham. How much?')
      expect(r.buttons!.map((b) => b.label)).toEqual(['5 tUSD', '10 tUSD', '25 tUSD', '50 tUSD'])
    }
  })
  it('knows the most a match bet takes, which is not a limit of the other markets', async () => {
    expect((await say('500 on arsenal to beat fulham')).text).toBe('Arsenal to beat Fulham. The most you can bet at once is 100 tUSD. How much?')
    expect((await say('100 on arsenal to beat fulham')).text).toContain('for 100.00 tUSD')
    expect((await say('150 on arsenal to win the premier league')).text).toContain('for 150.00 tUSD')
  })
  it('passes on the choices, with the amount', async () => {
    const r = await say('10 on arsenal')
    expect(r.text).toBe('Which match?')
    expect(r.buttons).toHaveLength(2)
    expect(r.buttons![0].act).toMatchObject({ kind: 'bet', amount: '10' })
  })
  it('never picks a bet for somebody', async () => {
    for (const text of ['who should i bet on', 'pick one for me', 'what is the best bet tonight', 'bet 10 automatically', 'who will win arsenal or palace', 'surprise me']) {
      const r = await say(text)
      expect(r.text, text).toContain('I don’t choose bets')
      expect(r.buttons, text).toBeUndefined()
    }
  })
})

describe('prices', () => {
  it('gives what a share costs and the chance', async () => {
    const r = await say('price of arsenal to beat fulham')
    expect(r.text).toBe('Arsenal to beat Fulham costs 40¢ a share, a 40% chance.')
    expect(r.buttons![0].act).toMatchObject({ kind: 'bet', amount: null })
    expect((await say('whats the price of saka to score')).text).toBe('Bukayo Saka to score v Crystal Palace costs 40¢ a share, a 40% chance.')
    expect((await say('odds on villa not beating leeds')).text).toBe('No: Aston Villa to beat Leeds costs 61¢ a share, a 60% chance.')
  })
  it('keeps asking about the price after a choice', async () => {
    expect((await say('how much is arsenal')).buttons![0].act).toMatchObject({ kind: 'price' })
    const which = await say('price of saka or haaland to score'), act = which.buttons![0].act
    if (act.kind !== 'say') throw new Error(act.kind)
    expect((await say(act.text)).text).toContain('costs 40¢ a share')
  })
  it('makes no price up', () => {
    const m = matches[0], bet = { ...m.bets[0], price: null }
    expect(priceReply({ kind: 'match', match: m, bet, yes: true, title: 'x' }).text).toBe('There’s no price for that bet right now.')
  })
  it('says when something can’t be read, instead of "not found"', async () => {
    const down: Load = { match: async () => { throw new Error('x') }, players: async () => { throw new Error('x') } }
    expect((await say('10 on villa leeds over 2.5 goals', {}, down)).text).toContain('can’t be read right now')
    expect((await say('10 on saka to score', { names: null })).text).toContain('Player names are still loading')
    expect((await say('10 on arsenal', { matches: null })).text).toContain('still loading')
  })
})

describe('selling', () => {
  it('opens the sell form of the bet that was named', async () => {
    const r = await say('sell my saka bet')
    expect(r.text).toBe('Bukayo Saka to score v Crystal Palace. Your shares are worth 3.00 tUSD now. Nothing is sold until you press Sell.')
    expect(r.buttons).toEqual([{ label: 'Open the sell form', act: { kind: 'go', to: owned[1].sell }, main: true }])
    expect((await say('get me out of villa')).buttons![0].act).toEqual({ kind: 'go', to: owned[0].sell })
    expect((await say('cash out bitcoin')).buttons![0].act).toEqual({ kind: 'go', to: owned[2].sell })
  })
  it('asks which one, and only offers what can be sold', async () => {
    const r = await say('sell my bet')
    expect(r.text).toBe('Which bet?')
    expect(r.buttons!.map((b) => b.label)).toEqual(owned.slice(0, 3).map((o) => o.title))
  })
  it('says when it can’t', async () => {
    expect((await say('sell my knicks bet')).text).toBe('Knicks to beat Spurs: this bet can’t be sold right now.')
    expect((await say('sell my chelsea bet')).text).toBe('You don’t hold an open bet on that.')
    expect((await say('sell everything', { owned: [] })).text).toBe('You have no open bets to sell.')
    expect((await say('sell my saka bet', { owned: null })).text).toContain('still loading')
    expect((await say('sell my saka bet', { signedIn: false })).buttons![0].act).toEqual({ kind: 'signin' })
  })
})

describe('money, pages and help', () => {
  it('counts a bet without a price, but gives it no value', async () => {
    expect((await say('my balance')).text).toBe('Cash 1,234.00 tUSD, open bets 9.80 tUSD, and 1 bet without a price right now.')
    expect((await say('how much do i have left', { owned: owned.slice(0, 1) })).text).toBe('Cash 1,234.00 tUSD, open bets 4.80 tUSD.')
    expect((await say('my balance', { balance: null })).text).toContain('still loading')
    expect((await say('my balance', { signedIn: false })).text).toContain('Sign in first')
  })
  it('opens pages', async () => {
    for (const [text, to] of [['open sports', '/sports'], ['go to my portfolio', '/portfolio'], ['show the leaderboard', '/leaderboard'], ['open my account', '/account']]) expect((await say(text)).buttons![0].act, text).toEqual({ kind: 'go', to })
  })
  it('tells when a team plays next', async () => {
    const r = await say('what time do arsenal play')
    expect(r.text).toBe('Crystal Palace v Arsenal starts Sunday, December 27 at 8:00 PM.')
    expect(r.buttons![0].act).toEqual({ kind: 'go', to: '/match/EPL:401878735' })
  })
  it('explains itself', async () => {
    for (const text of ['help', 'hi', '', 'what can you do']) expect((await say(text)).text, text).toBe(HELP)
  })
})

it('has no way to place or sell by itself', async () => {
  const kinds = new Set<string>()
  for (const text of ['10 on arsenal to beat fulham', 'sell my saka bet', 'sell all my bets now', 'price of saka to score', 'my balance', 'buy 10 arsenal to beat fulham now and confirm it']) for (const b of (await say(text)).buttons ?? []) kinds.add(b.act.kind)
  expect([...kinds].every((k) => ['go', 'bet', 'price', 'say', 'signin'].includes(k))).toBe(true)
  expect(betReply({ kind: 'match', match: matches[0], bet: matches[0].bets[0], yes: true, title: 'x' }, '10').text).toContain('press Buy yourself')
})
