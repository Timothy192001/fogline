// Genre plan Step A1.4: fails if anything reachable from src/main.ts by static imports is a genre mode's heavy
// file (src/eras/, src/chronicle/, src/survive/, src/genre/placeholder.ts). Those load only with import().
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join, normalize, relative } from 'node:path'

const HEAVY = [/^src\/genre\/crowd(bench)?\.ts$/, /^src\/genre\/track\.ts$/, /^src\/eras\//, /^src\/chronicle\//, /^src\/survive\//, /^src\/genre\/placeholder\.ts$/]
const STATIC = /^\s*(?:import|export)\b(?:[^'"()]*?\bfrom\s*)?\s*['"]([^'"]+)['"]/gm

const seen = new Map() // file -> who imported it
const queue = ['src/main.ts']
seen.set('src/main.ts', null)
while (queue.length) {
  const f = queue.shift()
  const text = readFileSync(f, 'utf8')
  for (const m of text.matchAll(STATIC)) {
    const spec = m[1]
    if (/^\s*(?:import|export)\s+type\b/.test(m[0])) continue // types only: erased from the build
    if (!spec.startsWith('.')) continue
    let p = normalize(join(dirname(f), spec)).replaceAll('\\', '/')
    if (!existsSync(p)) { if (existsSync(p + '.ts')) p += '.ts'; else continue }
    if (!/\.(ts|js|mjs)$/.test(p) || seen.has(p)) continue
    seen.set(p, f)
    queue.push(p)
  }
}
const bad = [...seen.keys()].filter((f) => HEAVY.some((r) => r.test(f)))
if (bad.length) {
  const chain = (f) => { const c = []; for (let x = f; x; x = seen.get(x)) c.unshift(relative('.', x)); return c.join(' -> ') }
  console.error('Genre modes reached by static imports from src/main.ts:\n' + bad.map(chain).join('\n'))
  process.exit(1)
}
console.log(`genre no-static-import: ok (${seen.size} files reachable from src/main.ts, no genre mode chunk among them)`)
