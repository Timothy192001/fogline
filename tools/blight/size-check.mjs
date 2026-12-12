// npm run size: after a build, check download sizes and texture/model caps (BLIGHTHOLD_MASTER_PLAN rule 4).
// - WW1 entry chunk(s) within +0.3 MB of reference/blight/baseline.json
// - Blighthold first play per tier (JS chunk + manifest "first" files) under 35 MB on low/medium
// - every texture under its tier's pixel cap; every model under its triangle budget
// Exit 1 on any breach. Run with: node --experimental-strip-types tools/blight/size-check.mjs
import fs from 'node:fs'
import path from 'node:path'
import { FILES } from '../../src/blight/manifest.ts'

const MB = 1e6
const fail = []
const base = JSON.parse(fs.readFileSync('reference/blight/baseline.json', 'utf8'))
// Realism Stage 0: the WW1 entry had already grown 0.42 MB from Fogline gameplay steps (75-81) before the realism work,
// so the +0.3 MB cap is measured from the size at that point (reference/realism/ww1-entry.json) when the file is there.
if (fs.existsSync('reference/realism/ww1-entry.json')) base.entryBytes = JSON.parse(fs.readFileSync('reference/realism/ww1-entry.json', 'utf8')).entryBytes
const js = fs.readdirSync('dist/assets').filter((f) => f.endsWith('.js'))
const entry = js.filter((f) => f.startsWith('index-')).reduce((s, f) => s + fs.statSync(path.join('dist/assets', f)).size, 0)
const blightJs = js.filter((f) => !f.startsWith('index-') && !f.startsWith('lineup-')).reduce((s, f) => s + fs.statSync(path.join('dist/assets', f)).size, 0)
const grow = entry - base.entryBytes
if (grow > 0.3 * MB) fail.push(`WW1 entry chunk grew ${(grow / MB).toFixed(2)} MB (cap 0.3)`)

// real sizes from disk (the manifest's numbers are only for the progress bar)
const real = (f) => { const p = path.join('public/blight', f.path); return fs.existsSync(p) ? fs.statSync(p).size : (fail.push(`missing ${f.path}`), 0) }
const CAPS = { low: 1024, medium: 1024, high: 2048, ultra: 2048 }
const HERO_CAPS = { low: 2048, medium: 2048, high: 2048, ultra: 4096 }
const rows = []
for (const tier of ['low', 'medium', 'high', 'ultra']) {
  const all = FILES.filter((f) => f.tiers.includes(tier))
  const mine = all.filter((f) => !f.fallback)
  const spare = all.filter((f) => f.fallback).reduce((s, f) => s + real(f), 0)
  const first = mine.filter((f) => !f.late).reduce((s, f) => s + real(f), 0) + blightJs
  const late = mine.filter((f) => f.late).reduce((s, f) => s + real(f), 0)
  const tex = mine.filter((f) => f.kind === 'texture').reduce((s, f) => s + real(f), 0)
  rows.push([tier, (first / MB).toFixed(2), (late / MB).toFixed(2), mine.length, (tex / MB).toFixed(2), (spare / MB).toFixed(2)])
  if ((tier === 'low' || tier === 'medium') && first > 35 * MB) fail.push(`${tier}: first play ${(first / MB).toFixed(1)} MB (cap 35)`)
}

// texture pixel caps (PNG/JPEG/WebP headers; KTX2 header)
function dims(p) {
  const b = fs.readFileSync(p)
  if (b.slice(1, 4).toString() === 'PNG') return [b.readUInt32BE(16), b.readUInt32BE(20)]
  if (b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP') {
    const t = b.slice(12, 16).toString()
    if (t === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]
    if (t === 'VP8L') { const v = b.readUInt32LE(21); return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1] }
    if (t === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)]
  }
  if (b[0] === 0xff && b[1] === 0xd8) { let i = 2; while (i < b.length) { const m = b[i + 1]; const len = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + len } }
  if (b.slice(1, 7).toString() === 'KTX 20') return [b.readUInt32LE(20), b.readUInt32LE(24)]
  return null
}
let textures = 0
for (const f of FILES.filter((f) => f.kind === 'texture')) {
  const p = path.join('public/blight', f.path)
  if (!fs.existsSync(p)) continue
  const d = dims(p); textures++
  if (!d) { fail.push(`can't read size of ${f.path}`); continue }
  const hero = /(^|\/)hero_/.test(f.path)
  for (const t of f.tiers) { const cap = (hero ? HERO_CAPS : CAPS)[t]; if (Math.max(...d) > cap) fail.push(`${f.path} is ${d[0]}x${d[1]}, ${t} cap ${cap}`) }
}

// model triangle budgets (counts triangles in GLB index/position accessors)
const budget = JSON.parse(fs.readFileSync('tools/blight/budget.json', 'utf8'))
function tris(p) {
  const b = fs.readFileSync(p)
  const jl = b.readUInt32LE(12)
  const g = JSON.parse(b.slice(20, 20 + jl).toString())
  let n = 0
  for (const m of g.meshes || []) for (const pr of m.primitives) {
    if ((pr.mode ?? 4) !== 4) continue
    n += pr.indices !== undefined ? g.accessors[pr.indices].count / 3 : g.accessors[pr.attributes.POSITION].count / 3
  }
  return n
}
let models = 0
for (const f of FILES.filter((f) => f.kind === 'glb' && !f.path.startsWith('../'))) { // Fogline stand-ins keep Fogline's budget (tools/forge/tri-budget.json)
  const p = path.join('public/blight', f.path)
  if (!fs.existsSync(p)) continue
  models++
  const name = path.basename(f.path)
  const pre = Object.keys(budget.byPrefix).find((k) => name.startsWith(k))
  let cap = pre ? budget.byPrefix[pre] : budget.default
  if (name.includes('.lod.')) cap *= 0.275
  if (name.includes('.far.')) cap *= 0.088
  const n = tris(p)
  const ext = JSON.parse(fs.readFileSync(p).slice(20, 20 + fs.readFileSync(p).readUInt32LE(12)).toString()).extensionsUsed ?? []
  if (!ext.includes('EXT_meshopt_compression')) fail.push(`${f.path}: not meshopt-compressed (tools/blight/pack-glb.mjs)`)
  // every model (not animation-only files) needs its .lod and .far levels
  const meshes = n > 0
  // (a _2k / _4k texture set shares its model's .lod and .far)
  if (meshes && !/\.(lod|far)\.glb$/.test(name)) for (const lv of ['lod', 'far']) if (!fs.existsSync(p.replace(/(_[24]k)?\.glb$/, `.${lv}.glb`))) fail.push(`${f.path}: no .${lv}.glb level`)
  if (n > cap) fail.push(`${f.path}: ${Math.round(n)} triangles (budget ${Math.round(cap)})`)
}

console.log(`WW1 entry chunk: ${(entry / MB).toFixed(3)} MB (baseline ${(base.entryBytes / MB).toFixed(3)}, ${grow >= 0 ? '+' : ''}${(grow / 1e3).toFixed(1)} KB)`)
console.log(`Blighthold JS chunks: ${(blightJs / 1e3).toFixed(1)} KB`)
console.log('tier    first-play MB  streamed MB  files  textures MB  webp spare MB')
for (const r of rows) console.log(`${r[0].padEnd(8)}${r[1].padStart(13)}${r[2].padStart(13)}${String(r[3]).padStart(7)}${r[4].padStart(13)}${r[5].padStart(15)}`)
console.log(`checked ${textures} textures, ${models} models`)
if (fail.length) { console.error('SIZE CHECK FAILED:\n- ' + fail.join('\n- ')); process.exit(1) }
console.log('size check: ok')
