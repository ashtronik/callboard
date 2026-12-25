import { beforeEach, describe, expect, it } from 'vitest'
import { readPick, type PlayerBet } from '../bets'
import type { Match } from '../match'
import { playerAnswers, readPlayerLines, type PlayerSummary } from '../playerResults'

const team = (id: string) => ({ id, name: id, short: id, letters: '', logo: '', color: '', score: 0 })
const match = (league: 'EPL' | 'NBA'): Match =>
  ({ league, eventId: '9', kickoff: 0, state: 'post', finished: true, closing: false, detail: 'FT', reds: 0, corners: 0, home: team('100'), away: team('200') })
const who = (...ids: (number | string)[]) => ids.map((id) => ({ athlete: { id: String(id) } }))

// Football: players 1-11 start at home and 21-31 away; 12 comes on, 13 never does.
// Home 2-1: 9 scores twice (10 assists one), 22 scores for the away side.
type Row = { starter?: boolean; subbedIn?: boolean; g?: number; a?: number; s?: number; y?: number; r?: number }
const row = (id: number, r: Row = {}) => ({
  athlete: { id: String(id) }, starter: r.starter ?? true, subbedIn: r.subbedIn ?? false,
  stats: [['totalGoals', r.g], ['goalAssists', r.a], ['shotsOnTarget', r.s], ['yellowCards', r.y], ['redCards', r.r]].map(([name, value]) => ({ name: name as string, value: Number(value ?? 0) })),
})
const range = (from: number) => Array.from({ length: 11 }, (_, i) => from + i)
let epl: Required<Pick<PlayerSummary, 'header' | 'rosters' | 'keyEvents' | 'boxscore'>>
let nba: Required<Pick<PlayerSummary, 'header' | 'plays' | 'boxscore'>>

beforeEach(() => {
  epl = {
    header: { id: '9' },
    rosters: [
      { homeAway: 'home', team: { id: '100' }, roster: [...range(1).map((id) => row(id, id === 9 ? { g: 2, s: 3 } : id === 10 ? { a: 1, s: 1 } : id === 5 ? { y: 1 } : {})), row(12, { starter: false, subbedIn: true }), { ...row(13, { starter: false }), stats: [] }] },
      { homeAway: 'away', team: { id: '200' }, roster: range(21).map((id) => row(id, id === 22 ? { g: 1, s: 1 } : {})) },
    ],
    keyEvents: [
      { type: { text: 'Goal - Header' }, scoringPlay: true, participants: who(9, 10) },
      { type: { text: 'Penalty - Scored' }, scoringPlay: true, participants: who(9) },
      { type: { text: 'Goal' }, scoringPlay: true, participants: who(22) },
      { type: { text: 'Yellow Card' }, participants: who(5) },
    ],
    boxscore: { teams: [{ team: { id: '100' }, statistics: [{ name: 'shotsOnTarget', displayValue: '4' }] }, { team: { id: '200' }, statistics: [{ name: 'shotsOnTarget', displayValue: '1' }] }] },
  }
  // Basketball: 1-5 at home (1 scores a three, a two and a free throw), 11-15 away.
  const box = (id: string, from: number, pts: number[]) => ({
    team: { id }, statistics: [{
      names: ['MIN', 'PTS', '3PT', 'REB', 'AST'],
      athletes: [...pts.map((p, i) => ({ athlete: { id: String(from + i) }, didNotPlay: false, stats: ['30', String(p), i || from > 1 ? '0-1' : '1-4', i === 1 ? '2' : '0', i === 1 && from === 1 ? '1' : '0'] })),
        { athlete: { id: String(from + 5) }, didNotPlay: true, stats: [] }],
    }],
  })
  nba = {
    header: { id: '9' },
    boxscore: { players: [box('100', 1, [6, 0, 0, 0, 0]), box('200', 11, [2, 0, 0, 0, 0])] },
    plays: [
      { type: { text: 'Jump Shot' }, text: 'A makes 25-foot three point jumper (B assists)', scoringPlay: true, scoreValue: 3, participants: who(1, 2) },
      { type: { text: 'Layup' }, text: 'A makes layup', scoringPlay: true, scoreValue: 2, participants: who(1) },
      { type: { text: 'Free Throw - 1 of 1' }, text: 'A makes free throw', scoringPlay: true, scoreValue: 1, participants: who(1) },
      { type: { text: 'Dunk' }, text: 'C makes dunk', scoringPlay: true, scoreValue: 2, participants: who(11) },
      { type: { text: 'Defensive Rebound' }, participants: who(2) }, { type: { text: 'Offensive Rebound' }, participants: who(2) },
      { type: { text: 'Defensive Rebound' }, participants: who(12) }, { type: { text: 'Defensive Rebound' }, participants: who(12) },
    ],
  }
})

const football = (pick: string) => {
  const a = playerAnswers(readPick(pick, 'EPL') as PlayerBet, readPlayerLines(match('EPL'), { home: 2, away: 1 }, epl))
  return [a.table, a.events]
}
const basketball = (pick: string) => {
  const a = playerAnswers(readPick(pick, 'NBA') as PlayerBet, readPlayerLines(match('NBA'), { home: 6, away: 2 }, nba))
  return [a.table, a.events]
}
const YES = ['Yes', 'Yes'], NO = ['No', 'No'], VOID = ['Void', 'Void'], NONE = [null, null]

describe('football players', () => {
  it.each([
    ['player-9-goals-0.5', YES], ['player-9-goals-1.5', YES], ['player-22-goals-0.5', YES], ['player-22-goals-1.5', NO], ['player-10-goals-0.5', NO],
    ['player-10-assists-0.5', YES], ['player-9-assists-0.5', NO],
    ['player-9-shots-1.5', YES], ['player-10-shots-1.5', NO], ['player-10-shots-0.5', YES],
    ['player-5-cards-0.5', YES], ['player-6-cards-0.5', NO],
    ['player-12-goals-0.5', NO], // came on and didn't score
    ['player-13-goals-0.5', VOID], // stayed on the bench
    ['player-999-goals-0.5', VOID], // not even in the squad for the match
  ])('%s', (pick, answers) => expect(football(pick)).toEqual(answers))

  it('gives no answer when the two records differ', () => {
    epl.keyEvents[3].participants = who(6)
    expect(football('player-5-cards-0.5')).toEqual(['Yes', 'No'])
    expect(football('player-6-cards-0.5')).toEqual(['No', 'Yes'])
  })
  it('does not count an own goal for the player, or as a missing scorer', () => {
    epl.rosters[1].roster![1] = row(22)
    epl.keyEvents[2] = { type: { text: 'Own Goal' }, scoringPlay: true, participants: who(3) }
    expect(football('player-3-goals-0.5')).toEqual(NO)
    expect(football('player-9-goals-0.5')).toEqual(YES)
  })
  it('does not check shots when the players don’t add up to the team', () => {
    epl.boxscore.teams![0].statistics![0].displayValue = '5'
    expect(football('player-9-shots-0.5')).toEqual(['Yes', null])
    expect(football('player-22-shots-0.5')).toEqual(YES)
  })
  it('does not call a bet off when the events say the player did something', () => {
    epl.keyEvents.push({ type: { text: 'Goal' }, scoringPlay: true, participants: who(13) })
    expect(football('player-13-goals-0.5')).toEqual(['Void', null])
  })
  it('still calls it off when a player was only booked on the bench', () => {
    epl.keyEvents.push({ type: { text: 'Yellow Card' }, participants: who(13) })
    expect(football('player-13-cards-0.5')).toEqual(VOID)
  })
  it('never reads a missing number as 0', () => {
    epl.rosters[0].roster![5].stats = [{ name: 'totalGoals', value: 0 }]
    expect(football('player-6-cards-0.5')).toEqual([null, 'No'])
    expect(football('player-6-assists-0.5')).toEqual([null, 'No'])
  })
  it.each<[string, () => void]>([
    ['another match', () => { epl.header.id = '8' }],
    ['a goal with no scorer yet', () => { epl.rosters[0].roster![8] = row(9, { g: 1, s: 3 }) }],
    ['a line-up that is not complete', () => { epl.rosters[1].roster!.pop() }],
    ['the teams the wrong way round', () => { epl.rosters.forEach((r) => { r.homeAway = r.homeAway === 'home' ? 'away' : 'home' }) }],
    ['the line-up of another team', () => { epl.rosters[1].team!.id = '300' }],
    ['no line-ups', () => { epl.rosters = [] }],
  ])('answers nothing for %s', (_, change) => {
    change()
    for (const pick of ['player-9-goals-0.5', 'player-13-goals-0.5']) expect(football(pick)).toEqual(NONE)
  })
})

describe('basketball players', () => {
  it.each([
    ['player-1-points-5.5', YES], ['player-1-points-6.5', NO], ['player-1-threes-0.5', YES], ['player-1-threes-1.5', NO],
    ['player-2-assists-0.5', YES], ['player-2-rebounds-1.5', YES], ['player-2-rebounds-2.5', NO], ['player-3-points-0.5', NO],
    ['player-6-points-9.5', VOID], ['player-999-points-9.5', VOID],
  ])('%s', (pick, answers) => expect(basketball(pick)).toEqual(answers))

  it('gives no answer only where the records put the player on different sides of the line', () => {
    nba.plays.splice(4, 1)
    expect(basketball('player-2-rebounds-1.5')).toEqual(['Yes', 'No'])
    expect(basketball('player-2-rebounds-0.5')).toEqual(YES)
  })
  it.each<[string, () => void]>([
    ['another match', () => { nba.header.id = '8' }],
    ['players who don’t add up to the score', () => { nba.boxscore.players![0].statistics![0].athletes![0].stats![1] = '5' }],
    ['no list of plays', () => { nba.plays = [] }],
    ['a table with players missing', () => { nba.boxscore.players![0].statistics![0].athletes!.splice(3, 2) }],
    ['a team with no numbers', () => { nba.boxscore.players!.pop() }],
  ])('answers nothing for %s', (_, change) => {
    change()
    for (const pick of ['player-1-points-5.5', 'player-6-points-9.5']) expect(basketball(pick)).toEqual(NONE)
  })
})
