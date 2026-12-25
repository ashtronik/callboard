import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { inGroups, pacer, remember } from '../remember'
import { coinstats } from '../price'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('sharing answers', () => {
  it('asks once for everyone, then again when it is old', async () => {
    const load = vi.fn(async () => 1)
    await Promise.all([remember('a', 1_000, load), remember('a', 1_000, load)])
    expect(load).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1_001)
    await remember('a', 1_000, load)
    expect(load).toHaveBeenCalledTimes(2)
  })
  it('never remembers a failure', async () => {
    await expect(remember('b', 1_000, async () => { throw new Error('down') })).rejects.toThrow('down')
    expect(await remember('b', 1_000, async () => 2)).toBe(2)
  })
  it('keeps the order while running a few at a time', async () => {
    let running = 0, most = 0
    const work = inGroups([5, 1, 3, 2], 2, async (n) => {
      most = Math.max(most, ++running)
      await new Promise((r) => setTimeout(r, n))
      running--
      return n * 10
    })
    await vi.runAllTimersAsync()
    expect(await work).toEqual([50, 10, 30, 20])
    expect(most).toBe(2)
  })
})

describe('staying under the limit of the price source', () => {
  it('spaces its calls evenly', async () => {
    const turn = pacer(18), starts: number[] = []
    const all = Promise.all(Array.from({ length: 64 }, async () => { await turn(); starts.push(Date.now()) }))
    await vi.runAllTimersAsync()
    await all
    expect(starts).toHaveLength(64)
    for (const s of starts) expect(starts.filter((x) => x >= s && x < s + 1_000).length).toBeLessThanOrEqual(19)
    // Evenly spaced: a bunch at the start of each second was refused for real.
    for (const s of starts) expect(starts.filter((x) => x >= s && x < s + 100).length).toBeLessThanOrEqual(2)
    expect(Math.max(...starts) - Math.min(...starts)).toBeLessThan(3_600)
  })
  it('tries again when it is refused, and gives up on a real error', async () => {
    const answers = [429, 429, 200]
    const call = vi.fn(async () => Response.json({ ok: true }, { status: answers.shift() }))
    vi.stubGlobal('fetch', call)
    const got = coinstats('markets/x')
    await vi.runAllTimersAsync()
    expect(await got).toEqual({ ok: true })
    answers.push(500)
    await expect(coinstats('markets/x')).rejects.toThrow('coinstats 500')
    expect(call).toHaveBeenCalledTimes(4)
  })
})
