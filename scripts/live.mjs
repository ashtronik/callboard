// Operator tool for live bets. Uses the same code as the server.
//   node scripts/live.mjs open NBA <espn event> home|away <price slug> [hold seconds]
//   node scripts/live.mjs show|pause|resume|pay <id>
//   node scripts/live.mjs call <id> Yes|No|Void
import { createRequire } from 'node:module'
import { loadEnvFile } from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const web = fileURLToPath(new URL('../web/', import.meta.url))
process.chdir(web)
loadEnvFile('.env.local')
const { runnerImport } = await import(pathToFileURL(createRequire(web).resolve('vite')))
const load = async (file) => (await runnerImport(`./server/${file}.ts`, { configFile: false, root: web, logLevel: 'error' })).module

const [command, a, b, c, d, e] = process.argv.slice(2)
const ops = await load('liveOps')
const run = {
  open: () => ops.openWinner({ league: a, eventId: b, team: c, slug: d }, e ? Number(e) : undefined),
  show: async () => (await (await load('chain')).liveReader().bet({ id: BigInt(a) })).result,
  pause: () => ops.pause(BigInt(a)),
  resume: () => ops.resume(BigInt(a)),
  call: () => ops.call(BigInt(a), b),
  pay: () => ops.payEveryone(BigInt(a)),
}[command]
if (!run) throw new Error('Unknown command. See the top of this file.')
console.log(JSON.stringify(await run(), (_k, v) => (typeof v === 'bigint' ? String(v) : v), 1))
