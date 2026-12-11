// Fails if any file outside src/blight/ imports src/blight statically (only `import('./blight/...')` is allowed).
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
const bad = []
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) { if (!p.startsWith(join('src', 'blight'))) walk(p) } else if (/\.(ts|js)$/.test(p)) check(p) } }
const check = (p) => {
  readFileSync(p, 'utf8').split('\n').forEach((l, i) => {
    if (/^\s*(import|export)\b[^(]*from\s+['"][^'"]*\/blight\//.test(l) || /^\s*import\s+['"][^'"]*\/blight\//.test(l)) bad.push(`${p}:${i + 1}: ${l.trim()}`)
  })
}
walk('src')
if (bad.length) { console.error('Static imports of src/blight found:\n' + bad.join('\n')); process.exit(1) }
console.log('no-static-import: ok (src/blight is only loaded with import())')
