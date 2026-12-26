import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { label, marketFor, marketMatch, pickOf, question, readPick, readQuestion, yesOutcome, type MatchBet } from '../bets'
import { fetchMatch, fetchMatches, readMatch, type Match } from '../match'
import { readOffer, readOffers } from '../offers'
// Real answers recorded on Dec 25, 2026.
import recorded from './fixtures/markets.json'

const villa = readMatch('EPL', recorded.epl.match)!
const knicks = readMatch('NBA', recorded.nba.match)!
const picks = (list: { pick: string }[]) => list.map((o) => o.pick)

describe('what a real match offers', () => {
  it('reads every kind of football bet we can settle', () => {
    expect(picks(readOffers(recorded.epl.markets, villa))).toEqual([
      'home', 'draw', 'away',
      'goals-0.5', 'goals-1.5', 'goals-2.5', 'goals-3.5', 'goals-4.5',
      'home-goals-0.5', 'home-goals-1.5', 'home-goals-2.5',
      'away-goals-0.5', 'away-goals-1.5', 'away-goals-2.5', 'away-goals-3.5',
      'both-score', 'home-by-1.5', 'home-by-2.5', 'away-by-1.5', 'away-by-2.5',
      'half-goals-0.5', 'half-goals-1.5', 'home-half',
      'corners-7.5', 'corners-8.5', 'corners-9.5', 'home-corners-5.5',
    ])
  })
  it('reads basketball, and shows only the closest lines', () => {
    const list = readOffers(recorded.nba.markets, knicks)
    expect(list[0].pick).toBe('home')
    expect(picks(list).filter((p) => p.startsWith('points-'))).toHaveLength(7)
    // Player markets are too wide to be a real price.
    expect(picks(list).join()).not.toMatch(/wembanyama/i)
  })
  it('prices the side our bet means, not the side listed first', () => {
    // Listed as "Spurs, Knicks"; our bet is the Knicks, at home.
    const market = recorded.nba.markets.find((m) => m.question === 'Spurs vs. Knicks')!
    const offer = readOffer(market, knicks)!.offer
    expect(offer.question).toBe('Knicks to beat Spurs')
    expect(offer.yes.buy).toBe(BigInt(Math.round((1 - market.bestBid!) * 10_000)))
    expect(offer.no.buy).toBe(BigInt(Math.round(market.bestAsk! * 10_000)))
  })
})

describe('refusing a market', () => {
  const good = recorded.epl.markets.find((m) => m.question.endsWith(': O/U 2.5'))!
  it('accepts the untouched one', () => expect(readOffer(good, villa)?.offer.pick).toBe('goals-2.5'))
  it.each([
    ['its address and question disagree', { slug: good.slug.replace('2pt5', '3pt5') }],
    ['it is about another match', { question: 'Fulham FC vs. Leeds United FC: O/U 2.5' }],
    ['it is the same teams on another day', { endDate: '2027-04-10T14:00:00.000Z' }],
    ['it has no date', { endDate: undefined }],
    ['it has closed', { closed: true }],
    ['it is switched off', { active: false }],
    ['it stopped trading', { acceptingOrders: false }],
    ['nobody is buying', { bestBid: null }],
    ['the price is wide', { bestBid: 0.4, bestAsk: 0.52 }],
    ['the outcomes are not Over and Under', { outcomes: ['Yes', 'No'] }],
    ['we could not settle it', { question: 'Aston Villa FC vs. Leeds United FC: 1st Half O/U 4.5 Total Corners' }],
  ])('when %s', (_why, over) => expect(readOffer({ ...good, ...over }, villa)).toBeNull())
  it('for a team it does not know', () => {
    const unknown: Match = { ...villa, home: { ...villa.home, name: 'Wrexham' } }
    expect(marketMatch(unknown)).toBeNull()
    expect(readOffers(recorded.epl.markets, unknown)).toEqual([])
  })
})

describe('names of bets', () => {
  const all: MatchBet[] = [
    { kind: 'win', side: 'home' }, { kind: 'win', side: 'away' }, { kind: 'win', side: 'draw' },
    { kind: 'half', side: 'away' }, { kind: 'by', side: 'home', line: '1.5' }, { kind: 'both' },
    { kind: 'over', what: 'goals', of: 'match', line: '2.5' }, { kind: 'over', what: 'goals', of: 'half', line: '0.5' },
    { kind: 'over', what: 'goals', of: 'away', line: '1.5' }, { kind: 'over', what: 'corners', of: 'home', line: '5.5' },
  ]
  it('reads back what it writes', () => {
    for (const b of all) expect(readPick(pickOf(b), 'EPL')).toEqual(b)
    expect(readPick('points-213.5', 'NBA')).toEqual({ kind: 'over', what: 'points', of: 'match', line: '213.5' })
  })
  it.each(['', 'home ', 'goals-2', 'goals-2.25', 'half-corners-4.5', 'points-213.5', 'red-card', '__proto__'])('refuses %o in football', (p) => expect(readPick(p, 'EPL')).toBeNull())
  it.each(['away', 'draw', 'goals-2.5', 'both-score', 'home-half'])('refuses %o in basketball', (p) => expect(readPick(p, 'NBA')).toBeNull())
  it('says each bet in plain words', () => {
    expect(all.map((b) => label(b, villa))).toEqual([
      'Aston Villa to win', 'Leeds to win', 'Draw', 'Leeds to lead at half-time', 'Aston Villa to win by 2 or more',
      'Both teams to score', 'Over 2.5 goals', 'Over 0.5 first-half goals', 'Leeds over 1.5 goals', 'Aston Villa over 5.5 corners',
    ])
    expect(all.map((b) => question(b, villa))).toEqual([
      'Aston Villa to beat Leeds', 'Leeds to beat Aston Villa', 'Aston Villa v Leeds: draw', 'Leeds to lead Aston Villa at half-time',
      'Aston Villa to beat Leeds by 2 or more', 'Aston Villa v Leeds: both teams to score', 'Aston Villa v Leeds: over 2.5 goals',
      'Aston Villa v Leeds: over 0.5 first-half goals', 'Leeds over 1.5 goals v Aston Villa', 'Aston Villa over 5.5 corners v Leeds',
    ])
  })
  it('finds the market it came from', () => {
    for (const m of recorded.epl.markets) {
      const bet = readQuestion(m.question, villa)
      if (bet) expect(marketFor(bet, villa)).toBe(m.slug)
    }
    expect(yesOutcome({ kind: 'win', side: 'home' }, villa)).toBe('Yes')
    expect(yesOutcome({ kind: 'win', side: 'home' }, knicks)).toBe('New York Knicks')
  })
  it('does not guess when a team is not in the match', () => {
    expect(readQuestion('Will Fulham FC win on 2026-12-26?', villa)).toBeNull()
    expect(readQuestion('Spread: Fulham FC (-1.5)', villa)).toBeNull()
    expect(readQuestion('Will Aston Villa FC win on 2026-12-26?', villa)).toEqual({ kind: 'win', side: 'home' })
  })
  it('uses the day where the match is played', () => {
    const late = { ...knicks, kickoff: Date.parse('2026-12-26T03:30:00Z') / 1000 }
    expect(marketMatch(late)).toBe('nba-sas-nyk-2026-12-25')
  })
})

describe('the list of matches', () => {
  const answer = (events: unknown[]) => Response.json({ events })
  beforeEach(() => { vi.useFakeTimers({ now: Date.parse('2026-12-25T12:00:00Z') }); vi.spyOn(console, 'error').mockImplementation(() => {}) })
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

  it('lists each match once, soonest first, and leaves out unconfirmed times', async () => {
    const at = (id: string, date: string, timeValid = true) => ({ ...recorded.nba.match, id, date, competitions: [{ ...recorded.nba.match.competitions[0], timeValid }] })
    const days: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      days.push(url.split('dates=')[1])
      return answer([at('2', '2026-12-26T01:00Z'), at('1', '2026-12-25T17:00Z'), at('3', '2026-12-26T05:00Z', false)])
    })
    expect((await fetchMatches('NBA', 1)).map((m) => m.eventId)).toEqual(['1', '2'])
    expect(days).toEqual(['20261224', '20261225', '20261226'])
  })
  it('asks again when one call fails', async () => {
    let n = 0
    vi.stubGlobal('fetch', async () => (n++ ? Response.json(recorded.epl.match) : new Response('', { status: 500 })))
    expect(await fetchMatch('EPL', '401878737')).toMatchObject({ home: { short: 'Aston Villa' } })
    vi.stubGlobal('fetch', async () => new Response('', { status: 500 }))
    await expect(fetchMatch('EPL', '401878737')).rejects.toMatchObject({ code: 'no_score' })
  })
  it('still answers when one day fails, but not when all do', async () => {
    vi.advanceTimersByTime(3_600_000)
    vi.stubGlobal('fetch', async (url: string) => (url.endsWith('20261224') ? new Response('', { status: 500 }) : answer([recorded.epl.match])))
    expect(await fetchMatches('EPL', 0)).toHaveLength(1)
    vi.advanceTimersByTime(3_600_000)
    vi.stubGlobal('fetch', async () => new Response('', { status: 500 }))
    await expect(fetchMatches('EPL', 0)).rejects.toMatchObject({ code: 'no_matches' })
  })
})
