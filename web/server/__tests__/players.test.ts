import { describe, expect, it } from 'vitest'
import { sameTeam } from '../../../estimate/index.mjs'
import type { PlayerBet } from '../bets'
import { group, holdFor, pickOf, readPick } from '../bets'
import type { Match } from '../match'
import { findPlayer, playerLabel, playerQuestion, readSquad, type Player } from '../players'

const player = (id: string, name: string, team: 'home' | 'away' = 'home'): Player => ({ id, name, team, shirt: '', photo: '' })
const squads = [
  player('1', 'Bukayo Saka'), player('2', 'Gabriel Magalhães'), player('3', 'Gabriel Jesus'), player('4', 'Martin Ødegaard'),
  player('5', 'Joe Willock', 'away'), player('6', 'Jacob Murphy', 'away'), player('7', 'Alex Murphy', 'away'),
  player('8', "Nico O'Reilly", 'away'), player('9', 'Jay da Silva', 'away'), player('10', 'Ben Gannon-Doak', 'away'),
  player('11', 'Joelinton', 'away'), player('12', 'Jimmy Butler III', 'away'),
]

describe('which player a name means', () => {
  it.each([
    ['Bukayo Saka', '1'],
    ['Gabriel dos Santos Magalhaes', '2'],
    ['Martin Odegaard', '4'],
    ['Joseph Willock', '5'], // same surname and first letter
    ["Niko O'Reilly", '8'],
    ['Jay Dasilva', '9'],
    ['Ben Gannondoak', '10'],
    ['Joelinton Cassio', '11'],
    ['Jimmy Butler', '12'],
  ])('%s', (name, id) => expect(findPlayer(name, squads)?.id).toBe(id))

  it.each([
    ['two players fit', 'Gabriel'],
    ['a shared surname with another first name', 'Aaron Murphy'],
    ['a surname two players share, even with the right first letter', 'Jack Murphy'],
    ['the same surname but another first letter', 'Chris Willock'],
    ['a surname alone in another word', 'Willock Smith'],
    ['nobody', 'Lionel Messi'],
    ['no letters at all', '???'],
    ['nothing', ''],
  ])('nobody when %s', (_, name) => expect(findPlayer(name, squads)).toBeNull())
})

it('chooses nobody when two players have the same name', () =>
  expect(findPlayer('Danny Ward', [player('1', 'Danny Ward'), player('2', 'Danny Ward', 'away')])).toBeNull())

describe('squads', () => {
  it('reads both ways ESPN lists players', () => {
    const saka = { id: '1', displayName: 'Bukayo Saka', jersey: '7' }
    const tatum = { id: '2', displayName: 'Jayson Tatum', headshot: { href: 'https://a.espncdn.com/2.png' } }
    expect(readSquad({ athletes: [saka] }, 'home')).toEqual([{ id: '1', name: 'Bukayo Saka', team: 'home', shirt: '7', photo: '' }])
    expect(readSquad({ athletes: [{ items: [tatum, {}] }] }, 'away')).toEqual([{ id: '2', name: 'Jayson Tatum', team: 'away', shirt: '', photo: 'https://a.espncdn.com/2.png' }])
  })
  it('only takes photos from a safe address', () =>
    expect(readSquad({ athletes: [{ id: '1', displayName: 'A B', headshot: { href: 'javascript:alert(1)' } }] }, 'home')[0].photo).toBe(''))
})

describe('the wording of a bet', () => {
  const epl = { league: 'EPL', home: { short: 'Arsenal' }, away: { short: 'Chelsea' } } as Match
  const nba = { league: 'NBA', home: { short: 'Celtics' }, away: { short: 'Heat' } } as Match
  const bet = (pick: string, m: Match) => readPick(pick, m.league) as PlayerBet
  it.each([
    ['player-1-goals-0.5', 'Bukayo Saka to score'],
    ['player-1-goals-1.5', 'Bukayo Saka to score 2 or more'],
    ['player-1-assists-0.5', 'Bukayo Saka to have an assist'],
    ['player-1-shots-0.5', 'Bukayo Saka to have a shot on target'],
    ['player-1-shots-1.5', 'Bukayo Saka to have 2 or more shots on target'],
    ['player-1-cards-0.5', 'Bukayo Saka to be booked'],
  ])('%s is "%s"', (pick, words) => expect(playerLabel(bet(pick, epl), 'EPL', squads[0])).toBe(words))
  it('names the other team', () => {
    expect(playerQuestion(bet('player-1-goals-0.5', epl), epl, squads[0])).toBe('Bukayo Saka to score v Chelsea')
    expect(playerQuestion(bet('player-2-threes-3.5', nba), nba, player('2', 'Jimmy Butler III', 'away'))).toBe('Jimmy Butler III over 3.5 three-pointers v Celtics')
  })
})

describe('the short name of a player bet', () => {
  it('reads back what it writes', () => {
    for (const pick of ['player-4240-goals-0.5', 'player-1-shots-1.5']) expect(pickOf(readPick(pick, 'EPL')!)).toBe(pick)
    expect(pickOf(readPick('player-4240-points-24.5', 'NBA')!)).toBe('player-4240-points-24.5')
  })
  it.each(['player-4240-points-24.5', 'player-0-goals-0.5', 'player-1-goals-00.5', 'player-1-goals-1', 'player-1-goals-100.5', 'player--goals-0.5', 'player-1-offsides-0.5'])(
    'refuses %s in football', (pick) => expect(readPick(pick, 'EPL')).toBeNull())
  it('refuses football bets in basketball', () => expect(readPick('player-1-goals-0.5', 'NBA')).toBeNull())
  it('holds numbers that get revised for longer', () => {
    expect(holdFor(readPick('player-1-goals-0.5', 'EPL')!)).toBe(3_600)
    for (const p of ['player-1-assists-0.5', 'player-1-shots-0.5']) expect(holdFor(readPick(p, 'EPL')!)).toBe(43_200)
    expect(holdFor(readPick('player-1-points-9.5', 'NBA')!)).toBe(43_200)
  })
  it('has its own group', () => expect(group(readPick('player-1-cards-0.5', 'EPL')!)).toBe('To be booked'))
})

describe('club names', () => {
  it('are the same with "and" or "&"', () => expect(sameTeam('Brighton and Hove Albion', 'Brighton & Hove Albion')).toBe(true))
  it('are still told apart', () => expect(sameTeam('Manchester United', 'Manchester City')).toBe(false))
})
