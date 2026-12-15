// npm run size (second part): the player's WW2 rifleman (public/models/ww2_rifleman.glb) against its manifest
// (public/models/ww2_rifleman.json): file size, meshopt, every clip and node the game reads, triangles per LOD.
// Swapping in a newer export needs no edits here unless it is over a budget.
import { readFileSync, statSync } from 'node:fs'
const man = JSON.parse(readFileSync('public/models/ww2_rifleman.json', 'utf8'))
const file = `public/models/${man.model}`
const fail = []
const bytes = statSync(file).size
const b = readFileSync(file)
const g = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString())
if (bytes > man.budget.maxBytes) fail.push(`${file} is ${bytes} bytes (budget ${man.budget.maxBytes})`)
if (!(g.extensionsUsed ?? []).includes('EXT_meshopt_compression')) fail.push('not meshopt-compressed')
const clips = new Set((g.animations ?? []).map((a) => a.name))
for (const c of man.clips) if (!clips.has(c)) fail.push(`missing clip ${c}`)
const names = new Set(g.nodes.map((n) => n.name))
for (const n of man.nodes) if (!names.has(n)) fail.push(`missing node ${n}`)
const tris = [0, 0, 0]
for (const n of g.nodes) {
  if (n.mesh === undefined) continue
  const lv = /_LOD1/.test(n.name) ? 1 : /_LOD2/.test(n.name) ? 2 : 0
  for (const p of g.meshes[n.mesh].primitives) tris[lv] += p.indices !== undefined ? g.accessors[p.indices].count / 3 : g.accessors[p.attributes.POSITION].count / 3
}
const caps = [man.budget.lod0Tris, man.budget.lod1Tris, man.budget.lod2Tris]
tris.forEach((t, i) => { if (t > caps[i]) fail.push(`LOD${i}: ${t} triangles (budget ${caps[i]})`) })
console.log(`ww2_rifleman.glb: ${(bytes / 1e6).toFixed(2)} MB (late load), ${clips.size} clips, triangles LOD0 ${tris[0]} / LOD1 ${tris[1]} / LOD2 ${tris[2]}`)
if (fail.length) { console.error('RIFLEMAN CHECK FAILED:\n- ' + fail.join('\n- ')); process.exit(1) }
console.log('rifleman check: ok')
