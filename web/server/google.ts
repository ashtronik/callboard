// Verifies a Google Identity Services ID token on the server.
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { env } from './env.js'
import { HttpError } from './http.js'

const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))

export interface GoogleIdentity {
  sub: string
  email: string
  name: string
  picture: string
}

export async function verifyGoogleIdToken(idToken: string): Promise<GoogleIdentity> {
  let payload
  try {
    ;({ payload } = await jwtVerify(idToken, JWKS, {
      audience: env.googleClientId,
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
    }))
  } catch {
    throw new HttpError(401, 'Google sign-in could not be verified. Try again.')
  }
  if (typeof payload.sub !== 'string' || !payload.sub) throw new HttpError(401, 'Google sign-in is missing an account id.')
  if (payload.email_verified !== true) throw new HttpError(401, 'Your Google email is not verified.')
  return {
    sub: payload.sub,
    email: String(payload.email ?? ''),
    name: String(payload.name ?? payload.given_name ?? 'Callboard user'),
    picture: String(payload.picture ?? ''),
  }
}
