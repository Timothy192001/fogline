// Triangle count of each character model and its detail levels, checked against tri-budget.json
// (the Fogline v1 counts: a character must never get more triangles than it had then).
//   node tools/forge/tricount.mjs [models folder]       exits with an error if anything is over budget
import { readFileSync, readdirSync } from 'node:fs'
const dir = process.argv[2] || 'public/models'
const budget = JSON.parse(readFileSync(new URL('./tri-budget.json', import.meta.url)))
let over = 0
for (const f of readdirSync(dir).filter((f) => f.endsWith('.glb') && /^(soldier|zombie)/.test(f)).sort()) {
  const b = readFileSync(`${dir}/${f}`)
  const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString())
  let tris = 0
  for (const m of j.meshes) for (const p of m.primitives) tris += j.accessors[p.indices].count / 3
  const max = budget[f]
  const bad = max !== undefined && tris > max
  if (bad) over++
  console.log(f.padEnd(26), String(tris).padStart(6), max === undefined ? '  (no budget)' : `/ ${max}${bad ? '  OVER BUDGET' : ''}`, (b.length / 1e6).toFixed(2) + ' MB')
}
if (over) { console.log(`${over} model(s) over the triangle budget`); process.exit(1) }
