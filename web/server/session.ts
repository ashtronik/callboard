// Session cookie: an HS256 JWT in an HttpOnly cookie.
import { SignJWT, jwtVerify } from 'jose'
import { env } from './env.js'
import { getCookie, HttpError } from './http.js'

export const COOKIE = 'cb_session'
const MAX_AGE = 60 * 60 * 24 * 30 // 30 days

export interface Session {
  /** Opaque user id, hex. */
  uid: string
  /** App wallet address (G…). */
  app: string
  /** How the user signed in: 'google' or the local-only 'dev'. */
  provider: 'google' | 'dev'
  name: string
  email: string
  picture: string
}

const key = () => new TextEncoder().encode(env.sessionSecret)

export async function createSessionCookie(s: Session): Promise<string> {
  const token = await new SignJWT({ ...s })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(key())
  return cookie(token, MAX_AGE)
}

export function clearSessionCookie(): string {
  return cookie('', 0)
}

function cookie(value: string, maxAge: number) {
  const secure = env.production || process.env.VERCEL === '1' ? '; Secure' : ''
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`
}

export async function getSession(req: Request): Promise<Session | null> {
  const token = getCookie(req, COOKIE)
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'] })
    return payload as unknown as Session
  } catch {
    return null
  }
}

export async function requireSession(req: Request): Promise<Session> {
  const s = await getSession(req)
  if (!s) throw new HttpError(401, 'Sign in to continue.', 'signed_out')
  return s
}
