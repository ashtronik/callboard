// Typed bets in the leagues added on Dec 27, 2026. Clubs in different leagues
// share names, and those must always be asked about.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { ask, type Load } from '../ask'
import { sidesOf, type Bet, type League, type Match, type Team } from '../bets'
import { rulesOf } from '../rules'
import { whyNot } from '../betCard'

const NOW = Date.parse('2026-12-31T12:00Z')
beforeAll(() => { vi.stubEnv('TZ', 'Africa/Lagos') })
afterAll(() => { vi.unstubAllEnvs() })

let next = 1
const team = (name: string, short: string): Team => ({ id: String(next++), name, short, letters: 'ABC', logo: '', color: '', score: 0 })
const bet = (pick: string, group: string, question: string): Bet => ({ pick, group, label: question, question, id: null, status: 'open', shares: { yes: 0n, no: 0n }, price: { yes: { buy: 5_100n, sell: 4_900n }, no: { buy: 5_100n, sell: 4_900n } } })
function game(league: League, h: [string, string], a: [string, string], day = 2): Match {
  const home = team(...h), away = team(...a), v = `${home.short} v ${away.short}`
  const two = league === 'NBA' || league === 'NFL'
  const bets = two
    ? [bet('home', 'Result', `${home.short} to beat ${away.short}`), bet('points-44.5', 'Points', `${v}: over 44.5 points`)]
    : [bet('home', 'Result', `${home.short} to beat ${away.short}`), bet('draw', 'Result', `${v}: draw`), bet('away', 'Result', `${away.short} to beat ${home.short}`), bet('goals-2.5', 'Goals', `${v}: over 2.5 goals`)]
  const eventId = String(next++)
  return { id: `${league}:${eventId}`, league, eventId, home, away, kickoff: Date.parse(`2027-01-0${day}T18:00Z`) / 1000, state: 'pre', finished: false, closing: false, detail: '', reds: 0, corners: 0, bets, pricesDown: false }
}
const matches = [
  game('LAL', ['Real Madrid', 'Real Madrid'], ['Getafe', 'Getafe']), game('LAL', ['Rayo Vallecano', 'Rayo'], ['Atlético Madrid', 'Atlético']),
  game('LAL', ['Espanyol', 'Espanyol'], ['Barcelona', 'Barcelona']), game('SEA', ['Internazionale', 'Inter Milan'], ['Sassuolo', 'Sassuolo']),
  game('SEA', ['Bologna', 'Bologna'], ['Juventus', 'Juventus']), game('FL1', ['Paris FC', 'Paris FC'], ['Le Havre AC', 'Le Havre']),
  game('FL1', ['Lens', 'Lens'], ['Paris Saint-Germain', 'PSG']), game('ELC', ['Watford', 'Watford'], ['Wolverhampton Wanderers', 'Wolves']),
  game('NBA', ['Minnesota Timberwolves', 'Timberwolves'], ['Denver Nuggets', 'Nuggets']), game('NBA', ['Atlanta Hawks', 'Hawks'], ['Chicago Bulls', 'Bulls']),
  game('NFL', ['Atlanta Falcons', 'Falcons'], ['New Orleans Saints', 'Saints'], 3), game('NFL', ['San Francisco 49ers', '49ers'], ['Philadelphia Eagles', 'Eagles'], 3),
]
const of = (id: string) => matches.find((m) => m.id === id)!
const load: Load = {
  match: async (id) => of(id), players: async () => { throw new Error('player prices cost money') },
  price: async (id, pick) => of(id).bets.find((b) => b.pick === pick)?.price ?? null,
}
const read = (text: string) => ask(text, { matches, names: null, markets: [], now: NOW }, load)

describe('typed bets in the new leagues', () => {
  it.each([
    ['barca 10', 'Barcelona to beat Espanyol'], ['real madrid 10', 'Real Madrid to beat Getafe'], ['atleti 10', 'Atlético to beat Rayo'],
    ['inter 10', 'Inter Milan to beat Sassuolo'], ['juve not to win 10', 'No: Juventus to beat Bologna'], ['paris fc 10', 'Paris FC to beat Le Havre'],
    ['psg 10', 'PSG to beat Lens'], ['niners 10', '49ers to beat Eagles'], ['eagles not to lose 10', 'Eagles to beat 49ers'],
    ['falcons saints over 44.5 points 10', 'Falcons v Saints: over 44.5 points'], ['draw in espanyol barcelona 10', 'Espanyol v Barcelona: draw'],
  ])('%s', async (text, title) => expect(await read(text)).toMatchObject({ bet: { title }, amount: '10' }))

  it.each([
    ['madrid 10', ['Real Madrid', 'Atlético']], ['paris 10', ['Paris FC', 'PSG']], ['wolves 10', ['Timberwolves', 'Wolves']], ['atlanta 10', ['Hawks', 'Falcons']],
  ])('%s: asks which one', async (text, teams) => {
    const answer = await read(text)
    if (!('ask' in answer)) throw new Error('did not ask')
    expect(answer.options).toHaveLength(2)
    for (const t of teams) expect(answer.options.some((o) => o.label.startsWith(`${t} to beat`)), t).toBe(true)
  })

  it('says what the NFL does not have', async () => {
    expect(await read('falcons saints draw 10')).toMatchObject({ ask: expect.stringContaining('no draw to bet on in the NFL') })
    expect(await read('falcons to score over 2.5 goals 10')).toMatchObject({ ask: expect.stringContaining('American football') })
  })
})

describe('an NFL game on the page', () => {
  const nfl = matches.find((m) => m.league === 'NFL')!
  it('has two sides on one bet', () => expect(sidesOf(nfl).map((s) => [s.name, s.yes, s.bet.pick])).toEqual([['Falcons', true, 'home'], ['Saints', false, 'home']]))
  it('says what happens when it ends level, only where that matters', () => {
    const level = 'If the game ends level, everyone gets back what they paid.'
    expect(rulesOf({ pick: 'home' }, 'NFL')).toContain(level)
    expect(rulesOf({ pick: 'points-44.5' }, 'NFL')).not.toContain(level)
    expect(rulesOf({ pick: 'home' }, 'NBA')).not.toContain(level)
  })
  it('names the sport when bets close', () => {
    expect(whyNot('closed', nfl)).toBe('NFL bets close at kick-off. The result is paid by itself.')
    expect(whyNot('closed', matches[0])).toBe('Football bets close at kick-off. The result is paid by itself.')
  })
})
