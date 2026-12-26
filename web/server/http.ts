// Small helpers for Web-standard Request/Response handlers.

export function json(data: unknown, init: ResponseInit = {}): Response {
  const body = JSON.stringify(data, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))
  const headers = new Headers(init.headers)
  headers.set('content-type', 'application/json; charset=utf-8')
  if (!headers.has('cache-control')) headers.set('cache-control', 'no-store')
  return new Response(body, { ...init, headers })
}

export function error(status: number, message: string, code?: string, price?: bigint): Response {
  return json({ error: message, code, price }, { status })
}

export async function readJson<T extends object>(req: Request): Promise<T> {
  const body: unknown = await req.json().catch(() => null)
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new HttpError(400, 'Request body must be a JSON object.')
  return body as T
}

export class HttpError extends Error {
  status: number
  code?: string
  /** The price right now, when the one asked for is gone. */
  price?: bigint
  constructor(status: number, message: string, code?: string, price?: bigint) {
    super(message)
    this.status = status
    this.code = code
    this.price = price
  }
}

/** Wraps a handler: turns HttpError into a JSON error and hides other errors. */
export function handle(fn: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    try {
      return await fn(req)
    } catch (e) {
      if (e instanceof HttpError) return error(e.status, e.message, e.code, e.price)
      console.error(e)
      return error(500, 'Something went wrong on our side. Try again.')
    }
  }
}

export function getCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.get('cookie') ?? ''
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k !== name) continue
    try { return decodeURIComponent(v.join('=')) } catch { return undefined }
  }
  return undefined
}

/** Only same-origin browser requests may change state (CSRF guard for cookie auth). */
export function requireSameOrigin(req: Request) {
  const origin = req.headers.get('origin')
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  if (!origin || !host) throw new HttpError(403, 'Missing origin.')
  // A sandboxed page sends the word "null", which is not an address.
  if (!URL.canParse(origin) || new URL(origin).host !== host) throw new HttpError(403, 'Cross-site request refused.')
}
