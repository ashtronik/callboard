import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const ONE = 'site.api.espn.com', TWO = 'site.web.api.espn.com'
let down: string[], asked: string[]
beforeEach(() => {
  vi.resetModules()
  down = []; asked = []
  vi.stubGlobal('fetch', async (input: string) => {
    const { hostname } = new URL(input)
    asked.push(hostname)
    if (down.includes(hostname)) throw new DOMException('timed out', 'TimeoutError')
    return Response.json({ from: hostname })
  })
})
afterEach(() => vi.unstubAllGlobals())
const ask = async () => (await import('../match.js')).espn('EPL', 'scoreboard/1')

it('asks the usual address once while it works', async () => {
  expect(await ask()).toEqual({ from: ONE })
  expect(asked).toEqual([ONE])
})
it('uses the other address when one is out of reach, and stays with it', async () => {
  down = [ONE]
  expect(await ask()).toEqual({ from: TWO })
  await ask()
  expect(asked).toEqual([ONE, TWO, TWO])
})
it('comes back when the second one fails', async () => {
  down = [ONE]; await ask()
  down = [TWO]
  expect(await ask()).toEqual({ from: ONE })
})
it('fails after asking both once', async () => {
  down = [ONE, TWO]
  await expect(ask()).rejects.toThrow('timed out')
  expect(asked).toEqual([ONE, TWO])
})
