import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Load } from '../ask'
import { asksAboutHoldings, betReply, command, HELP, inTwo, priceReply, type Known } from '../assist'
import type { Owned } from '../held'
import { load } from './load'
import { markets, matches, names, NOW } from './real'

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
  it('makes no price up', async () => {
    const m = matches[0], bet = { ...m.bets[0], price: null }
    expect((await priceReply({ kind: 'match', match: m, bet, yes: true, title: 'x' }, NOW, load)).text).toBe('There’s no price for that bet right now.')
  })
  it('asks for a new price during play, because the listed one can be minutes old', async () => {
    const live = matches.map((m) => (m.home.short === 'Knicks' && m.away.short === 'Spurs' ? { ...m, state: 'in' as const, kickoff: NOW / 1000 - 600 } : m))
    const now: Load = { ...load, price: async () => ({ yes: { buy: 7300n, sell: 7200n }, no: { buy: 2900n, sell: 2700n } }) }
    expect((await say('price of knicks to beat spurs', { matches: live }, now)).text).toContain('costs 73¢ a share')
    expect((await say('price of knicks to beat spurs', {}, now)).text).toContain('costs 40¢ a share')
    expect((await say('price of knicks to beat spurs', { matches: live }, { ...now, price: async () => { throw new Error('x') } })).text).toContain('can’t be read right now')
  })
  it('says when something can’t be read, instead of "not found"', async () => {
    const down: Load = { match: async () => { throw new Error('x') }, players: async () => { throw new Error('x') }, price: async () => { throw new Error('x') } }
    expect((await say('10 on villa leeds over 2.5 goals', {}, down)).text).toContain('can’t be read right now')
    expect((await say('10 on saka to score', { names: null })).text).toContain('Player names can’t be read right now')
    expect((await say('10 on arsenal', { matches: null })).text).toContain('can’t be read right now')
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
    expect((await say('sell my saka bet', { owned: null })).text).toContain('can’t be read right now')
    expect((await say('sell my saka bet', { signedIn: false })).buttons![0].act).toEqual({ kind: 'signin' })
  })
})

describe('money, pages and help', () => {
  it('counts a bet without a price, but gives it no value', async () => {
    expect((await say('my balance')).text).toBe('Cash 1,234.00 tUSD, open bets 9.80 tUSD, and 1 bet without a price right now.')
    expect((await say('how much do i have left', { owned: owned.slice(0, 1) })).text).toBe('Cash 1,234.00 tUSD, open bets 4.80 tUSD.')
    expect((await say('my balance', { balance: null })).text).toContain('can’t be read right now')
    // The header rounds down too, and both are on screen at once.
    expect((await say('my balance', { balance: 1234n * U + U - 1n })).text).toContain('Cash 1,234.99 tUSD')
    expect((await say('my balance', { signedIn: false })).text).toContain('Sign in first')
  })
  it('opens pages', async () => {
    for (const [text, to] of [['open sports', '/sports'], ['show me the markets', '/markets'], ['go to my portfolio', '/portfolio'], ['show the leaderboard', '/leaderboard'], ['open my account', '/account']]) expect((await say(text)).buttons![0].act, text).toEqual({ kind: 'go', to })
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

describe('things that could be read as something else', () => {
  const kinds = async (text: string, over: Partial<Known> = {}) => { const r = await say(text, over); return `${(r.buttons ?? []).map((b) => b.act.kind).join()}|${r.text}` }
  it.each([
    ['dont sell my villa bet', '|Okay, nothing is sold.'], ['dont cancel my villa bet', '|Okay, nothing is sold.'],
    ['remind me to bet 10 on villa', '|I can only set up a bet to place now'], ['if arsenal win put 10 on villa to beat leeds', '|I can only set up a bet to place now'],
    ['put 5 on saka to score every week', '|I can only set up a bet to place now'], ['sell when it hits 60', '|I can only set up a bet to place now'],
    ['bet 10 on villa to beat leeds then sell saka', '|One thing at a time'], ['sell my chelsea bet and buy villa', '|One thing at a time'], ['bet 10 on the lakers and sell it at 60', '|One thing at a time'],
    ['is it worth betting on villa', '|I don’t choose bets'], ['bet on the favourite in villa leeds 10', '|I don’t choose bets'], ['copy the top trader', '|I don’t choose bets'], ['should i sell saka', '|I don’t choose bets'],
    ['cancel my villa bet', 'go|A placed bet can’t be cancelled, but it can be sold. Aston Villa to beat Leeds.'], ['i want my villa bet back', 'go|Aston Villa to beat Leeds. Your shares'], ['take my money off villa', 'go|Aston Villa to beat Leeds. Your shares'],
    ['sell half my saka bet', 'go|Bukayo Saka to score v Crystal Palace. Your shares are worth 3.00 tUSD now. Set how many to sell in the form.'],
    ['sell saka and villa', 'go,go|Which bet?'], ['sell my knicks and villa bets', 'go|Which bet?'],
    ['how is my saka bet doing', 'go|Bukayo Saka to score v Crystal Palace. Your shares are worth'], ['what did villa cost me', 'go|Aston Villa to beat Leeds. Your shares are worth'], ['is my knicks bet winning', 'go|Knicks to beat Spurs. There’s no price for it right now.'],
    ['did my chelsea bet win', 'go|You don’t hold an open bet on that. Finished bets are in your portfolio.'], ['what bets do i have', 'go|Cash 1,234.00'],
    ['put my bet on villa to beat leeds', 'bet,bet,bet,bet|Aston Villa to beat Leeds. How much?'], ['villa to win their next game', 'bet,bet,bet,bet|Aston Villa to beat Leeds. How much?'],
    ['cash to score 10', 'bet|Matty Cash to score v Leeds, for 10.00 tUSD.'], ['bet 10 on villa when they play leeds', 'bet,bet,bet|Which result?'],
    ['show me arsenal matches', 'go,go|Which match'], ['open villa v leeds', 'go|Which match'], ['who do villa play next', 'go,go|Which match'],
    ['withdraw my money', 'go|tUSD is a test dollar with no value.'], ['deposit 100', 'go|tUSD is a test dollar with no value.'], ['portfolio', 'go|Here is Portfolio.'],
  ])('%s', async (text, want) => { const got = await kinds(text); expect(got.slice(0, want.length)).toBe(want) })
  it('asks a visitor to sign in where an account is needed', async () => {
    for (const text of ['cancel my villa bet', 'how is my saka bet doing', 'sign in', 'am i up']) expect(await kinds(text, { signedIn: false, owned: null, balance: null }), text).toMatch(/^signin\|/)
    expect(await kinds('10 on arsenal to beat fulham', { signedIn: false, owned: null, balance: null })).toMatch(/^bet\|/)
  })
})

it('knows which commands need what somebody holds', () => {
  for (const text of ['what do i hold', 'what bets do i have', 'which bets have i got', 'sell my saka bet', 'cancel my villa bet', 'cancel the villa bet', 'my balance', 'how is my saka bet doing', 'cash out', 'am i up']) expect(asksAboutHoldings(text), text).toBe(true)
  for (const text of ['10 on arsenal to win', 'price of saka to score', 'open sports', 'help']) expect(asksAboutHoldings(text), text).toBe(false)
})
it('splits an answer into a title and the rest', () => {
  expect(inTwo('That bet isn’t offered. For a match you can bet on goals.')).toEqual(['That bet isn’t offered', 'For a match you can bet on goals.'])
  expect(inTwo('Arsenal to beat Fulham. How much?')).toEqual(['Arsenal to beat Fulham', 'How much?'])
  expect(inTwo('Which match?')).toEqual(['Which match?', ''])
  expect(inTwo('No bookmaker has a price for C.J. McCollum on that yet.')).toEqual(['No bookmaker has a price for C.J. McCollum on that yet', ''])
  expect(inTwo('Over 24.5 points for Michael Porter Jr. now. How much?')[1]).toBe('How much?')
})

it('has no way to place or sell by itself', async () => {
  const kinds = new Set<string>()
  for (const text of ['10 on arsenal to beat fulham', 'sell my saka bet', 'sell all my bets now', 'price of saka to score', 'my balance', 'buy 10 arsenal to beat fulham now and confirm it']) for (const b of (await say(text)).buttons ?? []) kinds.add(b.act.kind)
  expect([...kinds].every((k) => ['go', 'bet', 'price', 'say', 'signin'].includes(k))).toBe(true)
  expect(betReply({ kind: 'match', match: matches[0], bet: matches[0].bets[0], yes: true, title: 'x' }, '10').text).toContain('press Buy yourself')
})
