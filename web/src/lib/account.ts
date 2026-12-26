// Client for the Callboard account API (web/api). Sessions live in an
// HttpOnly cookie, so nothing secret is ever readable from JavaScript.

export interface Me {
  signedIn: true
  user: { id: string; name: string; email: string; picture: string; provider: 'google' | 'dev' }
  appWallet: string
  granted: boolean
  createdAt: number
  externalWallets: string[]
}

export class ApiError extends Error {
  status: number
  code?: string
  /** The price right now, when the one asked for is gone. */
  price?: bigint
  constructor(message: string, status: number, code?: string, price?: bigint) {
    super(message)
    this.status = status
    this.code = code
    this.price = price
  }
}

/** Refuses before anything is sent, so nobody waits for an answer that can't come. */
export function needOnline(): void {
  if (navigator.onLine === false) throw new ApiError('You are offline, so nothing was sent.', 503, 'offline')
}

/** `patience` is how many milliseconds to wait for an answer. */
export async function api<T>(path: string, body?: unknown, patience?: number): Promise<T> {
  const res = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
    signal: patience === undefined ? undefined : AbortSignal.timeout(patience),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(data.error ?? 'Request failed.', res.status, data.code, typeof data.price === 'string' ? BigInt(data.price) : undefined)
  return data as T
}

export const accountApi = {
  config: () => api<{ googleClientId: string; accounts: string; network: string; devLogin: boolean }>('/api/config'),
  me: async (): Promise<Me | null> => {
    const r = await api<Me | { signedIn: false }>('/api/me')
    // Only a complete account (with its app wallet) counts as signed in.
    return r.signedIn && (r as Me).appWallet ? (r as Me) : null
  },
  signInWithGoogle: (credential: string) => api<{ newAccount: boolean; granted: boolean; appWallet: string }>('/api/auth/google', { credential }),
  devSignIn: (name: string) => api<{ newAccount: boolean; granted: boolean; appWallet: string }>('/api/auth/dev', { name }),
  signOut: () => api<{ ok: true }>('/api/auth/logout', {}),
  tx: <T = unknown>(action: string, args: Record<string, unknown>) =>
    api<{ ok: true; result: T; hash: string }>('/api/tx', { action, args: JSON.parse(JSON.stringify(args, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))) }),
  linkChallenge: (address: string) => api<{ xdr: string; token: string; networkPassphrase: string }>('/api/wallet/challenge', { address }),
  link: (signedXdr: string, token: string) => api<{ ok: true; wallet: string }>('/api/wallet/link', { signedXdr, token }),
  unlink: (address: string) => api<{ ok: true }>('/api/wallet/unlink', { address }),
}

/** Loads Google Identity Services once. */
let gisLoading: Promise<void> | null = null
export function loadGoogleIdentity(): Promise<void> {
  if (gisLoading) return gisLoading
  gisLoading = new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => { gisLoading = null; reject(new Error('Google sign-in could not load.')) }
    document.head.appendChild(s)
  })
  return gisLoading
}
