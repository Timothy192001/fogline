// Rebuild src/blight/manifest.ts from what is in public/blight/ (sizes measured from disk).
// Tiers: models/ and audio/ are used by every tier; textures/<tier>/ by that tier (textures/common/ by all);
// files streamed after play starts: textures/high|ultra (late). Character JSON files that point outside
// public/blight (Fogline stand-in models) bring those models in too, so `npm run size` counts them.
import fs from 'node:fs'
import path from 'node:path'
const ROOT = 'public/blight'
const ALL = ['low', 'medium', 'high', 'ultra']
const out = []
const add = (rel, kind, tiers, late = false, fallback = false) => {
  const p = path.join(ROOT, rel)
  if (!fs.existsSync(p) || out.some((f) => f.path === rel)) return
  out.push({ id: rel.replace(/\.[^.]+$/, '').replace(/^\.\.\//, 'fogline/') + (fallback ? '.fallback' : ''), path: rel, kind, tiers, bytes: fs.statSync(p).size, ...(late ? { late: true } : {}), ...(fallback ? { fallback: true } : {}) })
}
const walk = (dir) => fs.existsSync(dir) ? fs.readdirSync(dir).flatMap((f) => { const p = path.join(dir, f); return fs.statSync(p).isDirectory() ? walk(p) : [p] }) : []
for (const p of walk(ROOT)) {
  const rel = path.relative(ROOT, p).split(path.sep).join('/')
  if (rel.endsWith('README.md')) continue
  const top = rel.split('/')[0]
  if (top === 'models') {
    // cast models (Step 28) are fetched when a character first appears, not before play: streamed, like late textures
    const cast = /^models\/(player|watch|survivor|dead)_/.test(rel)
    const setTiers = /_4k\.glb$/.test(rel) ? ['ultra'] : /_2k\.glb$/.test(rel) ? ['high', 'ultra'] : ALL
    if (rel.endsWith('.glb')) add(rel, 'glb', setTiers, cast)
    if (rel.endsWith('.json')) {
      // <id>.high.json / <id>.ultra.json (Step 29): the High / Ultra sets, loaded only by those tiers
      const tiers = rel.endsWith('.ultra.json') ? ['ultra'] : rel.endsWith('.high.json') ? ['high', 'ultra'] : ALL
      add(rel, 'json', tiers)
      const m = JSON.parse(fs.readFileSync(p, 'utf8'))
      for (const k of ['model', 'lod', 'far', 'animations']) if (m[k]) add(path.posix.join('models', m[k]), 'glb', k === 'model' ? tiers : ALL, cast && k !== 'animations')
    }
  } else if (top === 'textures') {
    // low: low; medium: medium, and high/ultra start on it (textures.ts startTierFor); high: high + ultra, late
    const tier = rel.split('/')[1]
    const tiers = tier === 'medium' ? ['medium', 'high', 'ultra'] : tier === 'high' ? ['high', 'ultra'] : ALL.includes(tier) ? [tier] : ALL
    const fallback = rel.endsWith('.webp') && fs.existsSync(p.replace(/\.webp$/, '.ktx2'))
    add(rel, 'texture', tiers, tier === 'high' || tier === 'ultra', fallback)
  } else if (top === 'audio') add(rel, 'audio', ALL)
  else if (top === 'basis') add(rel, 'code', ALL) // KTX2 transcoder (three's, copied in)
  else add(rel, rel.endsWith('.json') ? 'json' : 'texture', ALL)
}
out.sort((a, b) => a.path.localeCompare(b.path))
const ts = `// Every Blighthold file: id, path under public/blight/, kind, the tiers that load it, size in bytes.
// Made by \`node tools/blight/manifest.mjs\` (run it after adding files; sizes are re-measured from disk).
import type { AssetEntry } from './assets.ts'

export const FILES: AssetEntry[] = [
${out.map((f) => '  ' + JSON.stringify(f).replace(/"(\w+)":/g, '$1: ').replace(/"/g, "'") + ',').join('\n')}
]
`
fs.writeFileSync('src/blight/manifest.ts', ts)
console.log(`manifest: ${out.length} files, ${(out.reduce((s, f) => s + f.bytes, 0) / 1e6).toFixed(2)} MB`)
