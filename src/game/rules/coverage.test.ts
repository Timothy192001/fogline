// Step 99: a guard so no plain rules file goes untested. Every src/game/rules/*.ts must be imported by at
// least one *.test.ts somewhere under src/game (most have their own; a few small ones are covered by core.test.ts).
// Run from the repo root (npm test does).
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'

const tests: string[] = []
const walk = (d: string) => { for (const f of readdirSync(d)) { const p = `${d}/${f}`; if (statSync(p).isDirectory()) walk(p); else if (f.endsWith('.test.ts')) tests.push(readFileSync(p, 'utf8')) } }
walk('src/game')

const files = readdirSync('src/game/rules').filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
assert.ok(files.length > 20, 'rules files found')
const untested = files.filter((f) => !tests.some((t) => t.includes(`/${f}'`)))
assert.deepEqual(untested, [], `rules files no test imports: ${untested.join(', ')}`)
console.log(`coverage ok (${files.length} rules files)`)
