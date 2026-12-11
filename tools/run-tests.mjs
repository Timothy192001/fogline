// Runs every *.test.ts under src/ with Node's type stripping. `npm test` calls this.
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
const found = []
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.test.ts')) found.push(p) } }
walk('src')
found.sort()
let failed = 0
for (const f of found) {
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', f], { stdio: 'inherit' })
  if (r.status !== 0) { failed++; console.error(`FAILED: ${f}`) }
}
console.log(`${found.length - failed}/${found.length} test files passed`)
process.exit(failed ? 1 : 0)
