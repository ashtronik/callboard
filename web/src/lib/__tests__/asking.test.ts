// A page that is left open must ask for prices at the pace we chose, not as fast as it can.
// These run the real hooks in real React and count what they ask for in a minute.
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Held } from '../held'

const asked = vi.hoisted(() => ({ n: {} as Record<string, number>, age: 0, fail: false }))
/** Counts, then answers. A loop is stopped at 100, so that the test fails instead of hanging. */
const answer = vi.hoisted(() => (what: string, data: unknown) => () => {
  asked.n[what] = (asked.n[what] ?? 0) + 1
  if (asked.n[what] > 100) return new Promise(() => {})
  return asked.fail ? Promise.reject(new Error('down')) : Promise.resolve({ data, at: Date.now() - asked.age, ahead: 0 })
})
vi.mock('../bets', async (real) => ({
  ...(await real<typeof import('../bets')>()),
  loadMatches: answer('list', []),
  loadMatch: answer('match', { id: 'EPL:1', state: 'post', kickoff: 0, bets: [] }),
}))
vi.mock('../held', async (real) => ({
  ...(await real<typeof import('../held')>()),
  loadHeld: () => answer('held', null)().then(() => []),
  loadFound: () => answer('found', null)().then(() => new Map()),
}))

import { useHeld, useMatch, useMatches, useRows } from '../useMatch'

let root: Root
/** The little of a browser page that React needs to run a part that draws nothing. */
function page() {
  const events = { addEventListener() {}, removeEventListener() {} }
  const document = { ...events, nodeType: 9, hidden: false, activeElement: null }
  vi.stubGlobal('document', document)
  vi.stubGlobal('window', { ...events, document, HTMLIFrameElement: class {}, setTimeout: (...a: Parameters<typeof setTimeout>) => setTimeout(...a) })
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  return { ...events, nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: document, textContent: '' } as unknown as Element
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  Object.assign(asked, { n: {}, age: 0, fail: false })
})
afterEach(async () => {
  await act(async () => root.unmount())
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** What a part asks for while it stays open for a minute. */
async function minute(use: () => void) {
  root = createRoot(page())
  await act(async () => root.render(createElement(() => { use(); return null })))
  for (let s = 0; s < 60; s++) await act(async () => { await vi.advanceTimersByTimeAsync(1_000) })
  return asked.n
}
const HELD: Held[] = []

test('the list of matches is asked for every 15 seconds', async () => {
  expect(await minute(() => { useMatches() })).toEqual({ list: 5 })
})
test('one match is asked for every 15 seconds', async () => {
  expect(await minute(() => { useMatch('EPL:1') })).toEqual({ match: 5 })
})
test('what somebody holds is asked for every 30 seconds, its prices every 10', async () => {
  expect(await minute(() => { useHeld('GABC'); useRows(HELD) })).toEqual({ held: 3, found: 7 })
})
test('old answers and failures are asked for again a few times, not for ever', async () => {
  asked.age = 3_600_000
  expect((await minute(() => { useMatches() })).list).toBeLessThanOrEqual(8)
  await act(async () => root.unmount())
  Object.assign(asked, { n: {}, age: 0, fail: true })
  expect((await minute(() => { useMatches() })).list).toBeLessThanOrEqual(8)
})
