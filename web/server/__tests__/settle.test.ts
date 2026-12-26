import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LiveBet, Status } from '../../src/contracts/live'
import type { Match } from '../match'
import type { Final, SettledMarket } from '../results'
import { GROUP, nextStep, run, settle as settleOnce, unpaid, world, type Verdict } from '../settle'

const KICKOFF = Date.parse('2026-12-26T12:30:00Z') / 1000
const HOUR = 3600
const HOLD = 600
const after = KICKOFF + 2 * HOUR

const match: Match = {
  league: 'EPL', eventId: '401878737', kickoff: KICKOFF, state: 'post', finished: true, closing: false, detail: 'FT', reds: 0, corners: 10,
  home: { id: '362', name: 'Aston Villa', short: 'Aston Villa', letters: 'AVL', logo: '', color: '', score: 2 },
  away: { id: '357', name: 'Leeds United', short: 'Leeds', letters: 'LEE', logo: '', color: '', score: 1 },
}
const final: Final = { score: { home: 2, away: 1 }, corners: { home: 6, away: 4 }, half: { home: 1, away: 0 }, players: null }
const EVENT = 'epl-ast-lee-2026-12-26'
const LINES: [pick: string, slug: string, question: string, yes: string, no: string][] = [
  ['goals-2.5', `${EVENT}-total-2pt5`, 'Aston Villa vs. Leeds United: O/U 2.5', 'Over', 'Under'], // Yes
  ['goals-3.5', `${EVENT}-total-3pt5`, 'Aston Villa vs. Leeds United: O/U 3.5', 'Over', 'Under'], // No
  ['both-score', `${EVENT}-btts`, 'Aston Villa vs. Leeds United: Both Teams to Score', 'Yes', 'No'], // Yes
  ['half-goals-0.5', `${EVENT}-first-half-total-0pt5`, 'Aston Villa vs. Leeds United: 1st Half O/U 0.5', 'Over', 'Under'], // Yes
]
const TRUE_RESULT = [true, false, true, true]

const called = (tag: 'Yes' | 'No' | 'Void', at: number) => ({ tag: 'Called', values: [{ tag, values: undefined }, BigInt(at)] }) as unknown as Status
const OPEN = { tag: 'Open', values: undefined } as unknown as Status

/** A pretend contract with the real one's rules, and two pretend sources. */
class Pretend {
  time = after
  bets: LiveBet[] = []
  held = new Map<string, { yes: bigint; no: bigint; paid: boolean }>()
  people = new Map<bigint, string[]>()
  wallet = new Map<string, bigint>()
  sent: string[] = []
  lookups = 0
  /** Seconds each transaction takes. */
  slow = 0
  final: Final | null = final
  match = match
  market: Record<string, Partial<SettledMarket> | Error> = {}
  /** Runs before each payout; throw to make it fail. */
  onPay: (list: { id: bigint; who: string }[]) => void = () => {}

  bet(line = 0, people: [who: string, yes: number, no: number][] = [['ann', 5, 0], ['ben', 0, 7]], over: Partial<LiveBet> = {}) {
    const id = BigInt(this.bets.length + 1)
    const [pick, slug] = LINES[line]
    let yes = 0n, no = 0n
    for (const [who, y, n] of people) {
      this.held.set(`${id}:${who}`, { yes: BigInt(y), no: BigInt(n), paid: false })
      yes += BigInt(y); no += BigInt(n)
    }
    this.people.set(id, people.map(([who]) => who))
    this.bets.push({ id, key: `EPL:401878737:${pick}:${slug}`, question: '', hold: BigInt(HOLD), refund_after: BigInt(KICKOFF + 48 * HOUR), round: 0, status: OPEN, holders: people.length, yes, no, cost: yes + no, ...over })
    return id
  }
  get = (id: bigint) => this.bets.find((b) => b.id === id)!
  status = (id: bigint) => { const s = this.get(id).status; return s.tag === 'Called' ? s.values[0].tag : s.tag }
  private over = (b: LiveBet) => b.status.tag === 'Called' && this.time >= Number(b.status.values[1]) + Number(b.hold)
  private tx = (what: string, size: number) => {
    expect(size).toBeLessThanOrEqual(GROUP)
    this.sent.push(what)
    this.time += this.slow
    return { hash: `tx${this.sent.length}` }
  }

  world = (): typeof world => ({
    now: () => this.time,
    bets: async () => structuredClone(this.bets),
    final: async (_league: string, _id: string, more: boolean) => {
      this.lookups++
      return { match: this.match, final: this.final && { ...this.final, half: more ? this.final.half : null, players: more ? this.final.players : null } }
    },
    market: async (slug: string) => {
      this.lookups++
      const i = LINES.findIndex((l) => l[1] === slug)
      const over = this.market[slug] ?? {}
      if (over instanceof Error) throw over
      const [, , question, yes, no] = LINES[i]
      return { slug, question, outcomes: [yes, no], outcomePrices: TRUE_RESULT[i] ? [1, 0] : [0, 1], resolved: true, closed: true, ...over }
    },
    holders: async (id: bigint, start: number) => this.people.get(id)!.slice(start, start + 50),
    holdings: async (list: { id: bigint; who: string }[]) => list.map(({ id, who }) => this.held.get(`${id}:${who}`)),
    call: async (results: { id: bigint; outcome: 'Yes' | 'No' | 'Void' }[]) => {
      let n = 0
      for (const { id, outcome } of results) {
        const b = this.get(id)
        if (this.over(b) || (b.status.tag === 'Called' && b.status.values[0].tag === outcome)) continue
        b.status = called(outcome, this.time); n++
      }
      return { ...this.tx('call', results.length), result: n }
    },
    pause: async (ids: bigint[]) => {
      for (const id of ids) if (!this.over(this.get(id))) this.get(id).status = { tag: 'Paused', values: undefined } as unknown as Status
      return { ...this.tx('pause', ids.length), result: ids.length }
    },
    refundLate: async (id: bigint) => {
      const b = this.get(id)
      if (b.status.tag === 'Called') throw new Error('Error(Contract, #103)')
      if (this.time < Number(b.refund_after)) throw new Error('Error(Contract, #111)')
      b.status = called('Void', this.time)
      return { ...this.tx('refund', 1), result: null }
    },
    pay: async (list: { id: bigint; who: string }[]) => {
      this.onPay(list)
      let total = 0n
      for (const { id, who } of list) {
        const b = this.get(id), h = this.held.get(`${id}:${who}`)
        if (!this.over(b) || b.status.tag !== 'Called') throw new Error('Error(Contract, #111)')
        if (!h || h.paid) continue
        const out = { Yes: h.yes, No: h.no, Void: h.yes + h.no }[b.status.values[0].tag]
        this.wallet.set(who, (this.wallet.get(who) ?? 0n) + out)
        b.yes -= h.yes; b.no -= h.no
        h.paid = true
        total += out
      }
      return { ...this.tx('pay', list.length), result: total }
    },
  }) as unknown as typeof world
}

let t: Pretend
beforeEach(() => { t = new Pretend(); vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.restoreAllMocks() })
const settle = () => run(t.world())
const wait = (seconds: number) => { t.time += seconds }

describe('who still has to be paid', () => {
  it('leaves out people who sold everything and people already paid', async () => {
    const id = t.bet(0, [['ann', 5, 0], ['out', 0, 0], ['ben', 0, 7], ['had', 4, 0]])
    t.held.get(`${id}:had`)!.paid = true
    expect(await unpaid(t.get(id), t.world())).toEqual([{ id, who: 'ann' }, { id, who: 'ben' }])
  })
})

describe('calling results', () => {
  it('calls what both sources agree on, then pays everyone once the wait is over', async () => {
    t.bet(0); t.bet(1)
    expect(await settle()).toMatchObject({ called: [{ id: 1n, outcome: 'Yes' }, { id: 2n, outcome: 'No' }], paid: 0, again: false })
    wait(HOLD)
    expect((await settle()).paid).toBe(0) // Stellar's clock may be a little behind
    wait(20)
    expect(await settle()).toMatchObject({ paid: 4, called: [], again: false })
    expect(t.wallet).toEqual(new Map([['ann', 5n], ['ben', 7n]])) // Yes paid Ann 5, No paid Ben 7
    expect(await settle()).toMatchObject({ paid: 0, hashes: [] })
  })

  it.each<[string, () => void]>([
    ['the market says the opposite', () => { t.market[LINES[0][1]] = { outcomePrices: [0, 1] } }],
    ['the market has not paid out yet', () => { t.market[LINES[0][1]] = { resolved: false } }],
    ['the market split 50/50', () => { t.market[LINES[0][1]] = { outcomePrices: [0.5, 0.5] } }],
    ['the match moved to another day', () => { t.match = { ...match, kickoff: KICKOFF + 72 * HOUR } }],
  ])('waits when %s, and says so', async (_n, change) => {
    const id = t.bet(0)
    change()
    expect(await settle()).toMatchObject({ called: [], waiting: [id], hashes: [] })
    expect(t.status(id)).toBe('Open')
  })

  it('does not even look for the market of a match that moved', async () => {
    t.bet(0)
    t.match = { ...match, kickoff: KICKOFF + 72 * HOUR }
    await settle()
    expect(t.lookups).toBe(1)
  })

  it('looks up the first half when a bet needs it', async () => {
    t.bet(0); t.bet(3)
    expect((await settle()).called).toEqual([{ id: 1n, outcome: 'Yes' }, { id: 2n, outcome: 'Yes' }])
  })

  it('does nothing while the match is not finished', async () => {
    const id = t.bet(0)
    t.final = null
    expect(await settle()).toMatchObject({ called: [], waiting: [], hashes: [] })
    expect(t.status(id)).toBe('Open')
  })

  it('does not ask anyone before kick-off, or about bets nobody holds', async () => {
    t.bet(0); t.bet(1, [])
    t.time = KICKOFF - 60
    await settle()
    expect(t.lookups).toBe(0)
    t.time = after
    expect((await settle()).called).toHaveLength(1)
    expect(t.lookups).toBe(2)
  })

  it('one source failing for one bet does not stop the others', async () => {
    const a = t.bet(0), b = t.bet(1)
    t.market[LINES[0][1]] = new Error('coinstats 500')
    expect(await settle()).toMatchObject({ called: [{ id: b, outcome: 'No' }], again: true })
    expect(t.status(a)).toBe('Open')
  })

  it('never calls more bets in one go than fit in a transaction', async () => {
    for (let i = 0; i < 60; i++) t.bet(i % 3)
    expect((await settle()).called).toHaveLength(60)
    expect(t.sent).toEqual(['call', 'call', 'call'])
  })

  it('starts no new call when time runs out, and asks to be run again', async () => {
    for (let i = 0; i < 60; i++) t.bet(i % 3)
    t.slow = 30
    expect(await settle()).toMatchObject({ called: { length: 50 }, again: true })
    expect(await settle()).toMatchObject({ called: { length: 10 }, again: false })
  })
})

describe('a result that changes during the wait', () => {
  it('is corrected when both sources change', async () => {
    const id = t.bet(0)
    await settle()
    t.final = { ...final, score: { home: 2, away: 0 } }
    t.market[LINES[0][1]] = { outcomePrices: [0, 1] }
    wait(HOLD - 60)
    expect((await settle()).called).toEqual([{ id, outcome: 'No' }])
    wait(120)
    expect((await settle()).paid).toBe(0) // the wait started again
    wait(HOLD)
    await settle()
    expect(t.wallet.get('ben')).toBe(7n)
    expect(t.wallet.get('ann')).toBe(0n)
  })

  it.each<[string, () => void]>([
    ['ESPN changes', () => { t.final = { ...final, score: { home: 2, away: 0 } } }],
    ['the market changes', () => { t.market[LINES[0][1]] = { outcomePrices: [0, 1] } }],
    ['ESPN says it is being played after all', () => { t.final = null }],
  ])('is taken back when only %s, and nobody is paid', async (_n, change) => {
    const id = t.bet(0)
    await settle()
    change()
    expect((await settle()).takenBack).toEqual([id])
    expect(t.status(id)).toBe('Paused')
    wait(2 * HOLD)
    expect(await settle()).toMatchObject({ paid: 0 })
    expect(t.wallet.size).toBe(0)
  })

  it('is not delayed by a second look, or by a source that is down', async () => {
    t.bet(0)
    await settle()
    wait(HOLD - 100)
    await settle()
    t.market[LINES[0][1]] = new Error('down')
    await settle()
    t.market[LINES[0][1]] = { resolved: false }
    await settle()
    wait(120)
    expect((await settle()).paid).toBe(2)
    expect(t.sent).toEqual(['call', 'pay'])
  })
})

describe('bets on players', () => {
  const lines = (over: object = {}) => new Map([['4240', { played: true, table: { goals: 1 }, events: { goals: 1 }, ...over }]])
  const bet = (pick = 'player-4240-goals-0.5') => t.bet(0, undefined, { key: `EPL:401878737:${pick}:bookmakers`, hold: 3_600n })

  it('calls and pays them from ESPN\'s two records, without any market', async () => {
    const id = bet()
    t.final = { ...final, players: lines() }
    expect(await settle()).toMatchObject({ called: [{ id, outcome: 'Yes' }], again: false })
    expect(t.lookups).toBe(1)
    wait(3_600 + 20)
    expect((await settle()).paid).toBe(2)
    expect(t.wallet.get('ann')).toBe(5n)
  })
  it.each<[string, Final | null, boolean]>([
    ['the records differ', { ...final, players: lines({ events: { goals: 0 } }) }, true],
    ['the player list is incomplete', { ...final, players: null }, true],
    ['the match is not over', null, false],
  ])('waits when %s', async (_n, now, waiting) => {
    const id = bet()
    t.final = now
    expect(await settle()).toMatchObject({ called: [], waiting: waiting ? [id] : [], hashes: [] })
  })
  it('takes the result back when a record is corrected during the wait', async () => {
    const id = bet()
    t.final = { ...final, players: lines() }
    await settle()
    t.final = { ...final, players: lines({ table: { goals: 0 } }) }
    expect((await settle()).takenBack).toEqual([id])
    t.final = { ...final, players: lines({ table: { goals: 0 }, events: { goals: 0 } }) }
    expect((await settle()).called).toEqual([{ id, outcome: 'No' }])
  })
  it('gives everyone their money back when the player never played, but not at once', async () => {
    const id = bet()
    t.final = { ...final, players: lines({ played: false, table: {}, events: {} }) }
    expect(await settle()).toMatchObject({ called: [], waiting: [id] })
    t.time = KICKOFF + 6 * HOUR
    expect((await settle()).called).toEqual([{ id, outcome: 'Void' }])
    wait(3_600 + 20)
    expect((await settle()).paid).toBe(2)
    expect(t.wallet).toEqual(new Map([['ann', 5n], ['ben', 7n]]))
  })
  it('settles beside match bets, with one look at ESPN each', async () => {
    t.bet(0); bet()
    t.final = { ...final, players: lines() }
    expect((await settle()).called).toHaveLength(2)
  })
})

describe('refunds', () => {
  it('gives everyone their money back 48 hours after kick-off, not before', async () => {
    const id = t.bet(0)
    t.final = null
    t.time = KICKOFF + 48 * HOUR - 60
    expect((await settle()).refunded).toEqual([])
    wait(65)
    expect((await settle()).refunded).toEqual([]) // Stellar's clock may be a little behind
    wait(25)
    expect((await settle()).refunded).toEqual([id])
    wait(HOLD + 20)
    expect((await settle()).paid).toBe(2)
    expect(t.wallet).toEqual(new Map([['ann', 5n], ['ben', 7n]]))
  })
  it('still pays the true result if we were away for 48 hours', async () => {
    t.bet(0)
    t.time = KICKOFF + 50 * HOUR
    expect(await settle()).toMatchObject({ called: [{ id: 1n, outcome: 'Yes' }], refunded: [] })
  })
  it('never turns a called-off bet into a result', async () => {
    const id = t.bet(0, undefined, { status: called('Void', after - 60) })
    await settle()
    expect(t.status(id)).toBe('Void')
    expect(t.lookups).toBe(0)
  })
})

describe('paying', () => {
  const crowd = (n: number): [string, number, number][] => Array.from({ length: n }, (_, i) => [`p${i}`, 1, 0])
  const final_ = { status: called('Yes', after - 2 * HOLD) }

  it('pays a crowd in groups, each person once, even when listed twice', async () => {
    const id = t.bet(0, crowd(60), final_)
    t.people.get(id)!.push('p0')
    t.get(id).holders++
    expect(await settle()).toMatchObject({ paid: 60, again: false })
    expect(t.sent).toEqual(['pay', 'pay', 'pay'])
    expect([...t.wallet.values()]).toEqual(Array(60).fill(1n))
  })

  it('puts people from different bets in one transaction', async () => {
    t.bet(0, crowd(3), final_); t.bet(1, crowd(3), final_)
    await settle()
    expect(t.sent).toEqual(['pay'])
    expect([...t.wallet.values()]).toEqual([2n, 2n, 2n])
  })

  it('leaves out only the person who cannot be paid', async () => {
    t.bet(0, crowd(30), final_)
    t.onPay = (list) => { if (list.some((h) => h.who === 'p7')) throw new Error('HostError: Error(Contract, #13)') }
    expect(await settle()).toMatchObject({ paid: 29, again: true })
    expect(t.wallet.has('p7')).toBe(false)
    t.onPay = () => {}
    expect(await settle()).toMatchObject({ paid: 1, again: false })
  })

  it('carries on where it stopped, and does not split when Stellar is down', async () => {
    t.bet(0, crowd(50), final_)
    let tries = 0
    t.onPay = () => { if (++tries === 2) throw new Error('fetch failed') }
    expect(await settle()).toMatchObject({ paid: 25, again: true })
    expect(tries).toBe(2)
    expect(await settle()).toMatchObject({ paid: 25, again: false })
    expect([...t.wallet.values()]).toEqual(Array(50).fill(1n))
  })

  it('two servers at once pay everyone once', async () => {
    t.bet(0, crowd(40), final_)
    await Promise.all([settle(), settle()])
    expect([...t.wallet.values()]).toEqual(Array(40).fill(1n))
  })

  it('starts nothing new when time runs out, and asks to be run again', async () => {
    t.bet(0, crowd(60), final_)
    t.onPay = () => { wait(30) }
    expect(await settle()).toMatchObject({ paid: 50, again: true })
    expect(await settle()).toMatchObject({ paid: 10, again: false })
  })
})

describe('being asked many times at once', () => {
  it('runs once and gives everyone the same answer, then can run again', async () => {
    const looked = vi.spyOn(world, 'bets').mockResolvedValue([])
    const [a, b] = await Promise.all([settleOnce(), settleOnce()])
    expect(a).toBe(b)
    expect(looked).toHaveBeenCalledTimes(1)
    await settleOnce()
    expect(looked).toHaveBeenCalledTimes(2)
  })
})

describe('the next step for one bet', () => {
  const bet = (status: Status = OPEN, over: Partial<LiveBet> = {}) => ({ yes: 1n, no: 0n, hold: BigInt(HOLD), refund_after: BigInt(KICKOFF + 48 * HOUR), status, ...over }) as LiveBet
  const says = (numbers: Verdict['numbers'], market: Verdict['market'], finished = true): Verdict => ({ finished, numbers, market })
  it.each<[string, LiveBet, Verdict | null, number, string]>([
    ['agreed', bet(), says('Yes', 'Yes'), after, 'call'],
    ['one source missing', bet(), says('Yes', null), after, 'wait'],
    ['both missing', bet(), says(null, null), after, 'wait'],
    ['agreed but not finished', bet(), says('Yes', 'Yes', false), after, 'wait'],
    ['called off', bet(called('Void', after - 60)), says('Yes', 'Yes'), after, 'wait'],
    ['nobody in it', bet(OPEN, { yes: 0n }), says('Yes', 'Yes'), after, 'nothing'],
    ['only No held', bet(OPEN, { yes: 0n, no: 1n }), says('Yes', 'Yes'), after, 'call'],
    ['called, still agreed', bet(called('Yes', after)), says('Yes', 'Yes'), after + 60, 'wait'],
    ['called, corners gone missing', bet(called('Yes', after)), says(null, 'Yes'), after + 60, 'wait'],
    ['final, whatever the sources say now', bet(called('Yes', after)), says('No', 'No'), after + 2 * HOLD, 'pay'],
  ])('%s', (_n, b, v, now, step) => expect(nextStep(b, v, now).do).toBe(step))
})
