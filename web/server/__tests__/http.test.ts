// Broken requests must be refused in plain words, never end in "our side" errors.
import { describe, expect, it } from 'vitest'
import { getCookie, readJson, requireSameOrigin } from '../http'

const post = (headers: Record<string, string>, body = '{}') => new Request('https://callboard.test/api/x', { method: 'POST', headers: { host: 'callboard.test', ...headers }, body })

describe('where a request comes from', () => {
  it('accepts our own page', () => expect(() => requireSameOrigin(post({ origin: 'https://callboard.test' }))).not.toThrow())
  it.each(['https://evil.example', 'null', '%%%', 'callboard.test'])('refuses %s', (origin) => {
    let status = 0
    try { requireSameOrigin(post({ origin })) } catch (e) { status = (e as { status: number }).status }
    expect(status).toBe(403)
  })
})

describe('reading what was sent', () => {
  it('reads an object', async () => expect(await readJson(post({}, '{"a":1}'))).toEqual({ a: 1 }))
  it.each(['null', '[]', '1', '"a"', '{', ''])('refuses %s', async (body) => {
    await expect(readJson(post({}, body))).rejects.toMatchObject({ status: 400 })
  })
  it('reads a cookie, and treats a broken one as missing', () => {
    expect(getCookie(post({ cookie: 'a=1; cb=x%20y' }), 'cb')).toBe('x y')
    expect(getCookie(post({ cookie: 'cb=%E0%A4%A' }), 'cb')).toBeUndefined()
  })
})
