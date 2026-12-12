// Genre C14: triangle and size budget of Holdfast's modern Forge models (public/eras/modern/models/). Each detail
// level stays within the largest Fogline character's (tools/forge/tri-budget.json), so a crowd of them costs no more.
//   node tools/genre/model-budget.mjs        exits with an error if anything is over
import { readFileSync, readdirSync } from 'node:fs'
const dir = 'public/eras/modern/models'
const fog = JSON.parse(readFileSync('tools/forge/tri-budget.json'))
const cap = (suffix) => Math.max(...Object.entries(fog).filter(([k]) => k.endsWith(suffix) && (suffix !== '.glb' || !/\.(lod|far)\.glb$/.test(k))).map(([, v]) => v))
/** Tim: the limits (triangles from Fogline's largest; megabytes for the phone download). */
const BUDGET = { '.glb': { tris: cap('.glb'), mb: 1.5 }, '.lod.glb': { tris: cap('.lod.glb'), mb: 0.5 }, '.far.glb': { tris: cap('.far.glb'), mb: 0.25 } }
let over = 0, n = 0
for (const f of readdirSync(dir).filter((f) => f.endsWith('.glb')).sort()) {
  const b = readFileSync(`${dir}/${f}`)
  const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString())
  let tris = 0
  for (const m of j.meshes) for (const p of m.primitives) tris += j.accessors[p.indices].count / 3
  const lv = f.endsWith('.lod.glb') ? '.lod.glb' : f.endsWith('.far.glb') ? '.far.glb' : '.glb'
  const lim = BUDGET[lv], mb = b.length / 1e6
  const bad = tris > lim.tris || mb > lim.mb
  if (bad) over++
  n++
  console.log(f.padEnd(26), String(tris).padStart(6), `/ ${lim.tris}`, mb.toFixed(2).padStart(5) + ' MB', `/ ${lim.mb}${bad ? '  OVER' : ''}`)
}
if (!n) { console.log('no modern models built'); process.exit(1) }
if (over) { console.log(`${over} file(s) over budget`); process.exit(1) }
console.log(`${n} files within budget`)
