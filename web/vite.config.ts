import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * Serves the Vercel functions in `api/` during `npm run dev`, so the local
 * app behaves like production. Each file exports GET/POST handlers that take
 * a Web Request and return a Response.
 */
function apiRoutes(): Plugin {
  return {
    name: 'callboard-api-routes',
    configureServer(server: ViteDevServer) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url ?? ''
        if (!url.startsWith('/api/')) return next()
        const path = url.split('?')[0].replace(/\/$/, '')
        const file = resolve(server.config.root, `${path.slice(1)}.ts`)
        if (!existsSync(file)) {
          res.statusCode = 404
          res.end('{"error":"Not found"}')
          return
        }
        try {
          const mod = await server.ssrLoadModule(file)
          const handler = mod[req.method ?? 'GET']
          if (typeof handler !== 'function') {
            res.statusCode = 405
            res.end('{"error":"Method not allowed"}')
            return
          }
          const chunks: Buffer[] = []
          for await (const c of req) chunks.push(c as Buffer)
          const headers = new Headers()
          for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v)
          const request = new Request(`http://${req.headers.host}${url}`, {
            method: req.method,
            headers,
            body: ['GET', 'HEAD'].includes(req.method ?? 'GET') ? undefined : Buffer.concat(chunks),
          })
          const response: Response = await handler(request)
          res.statusCode = response.status
          response.headers.forEach((v, k) => res.setHeader(k, v))
          res.end(Buffer.from(await response.arrayBuffer()))
        } catch (e) {
          console.error(e)
          res.statusCode = 500
          res.end('{"error":"Server error"}')
        }
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  // Server-side secrets for the dev API (web/.env.local, never committed).
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''))
  return {
    plugins: [react(), tailwindcss(), apiRoutes()],
    // The deploy script writes contract IDs to ../deployments; allow importing it.
    server: { fs: { allow: ['..'] } },
  }
})
