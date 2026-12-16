// Writes web/src/data/crests.json: team name → crest URL for every team in the
// leagues Callboard lists, so the app can show both crests on any match card.
import { writeFileSync, mkdirSync } from 'node:fs'
import { LEAGUES, crests, fixtures } from './sports.mjs'

const out = {}
for (const league of LEAGUES) {
  const [fx, crestOf] = await Promise.all([fixtures(league), crests(league)])
  for (const name of new Set(fx.flatMap((f) => [f.home, f.away]))) {
    const url = crestOf(name)
    if (url) out[name] = url
  }
}
const dir = new URL('../web/src/data/', import.meta.url)
mkdirSync(dir, { recursive: true })
writeFileSync(new URL('crests.json', dir), JSON.stringify(out, null, 1) + '\n')
console.log(`crests: ${Object.keys(out).length} teams`)
