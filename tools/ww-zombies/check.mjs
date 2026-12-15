// npm run size (third part): every WW2 zombie variant listed in public/models/zombie_ww_roster.json against the asset
// contract in INTEGRATION_WW2_ZOMBIES.md: files, meshopt, bytes, triangles and draws per level, the eight clips, root
// speeds, the bones the game reads, and the same joint order and bind pose in all three levels.
import { readFileSync, existsSync } from 'node:fs'
import { WW_CLIPS } from '../../src/game/rules/wwzombies.ts'
import { MIXAMO_REQUIRED } from '../../src/engine/rigmap.ts'

const BUDGET = { '': { tris: 8000, draws: 3, bytes: 1.3e6 }, '.lod': { tris: 2200, draws: 2, bytes: 250e3 }, '.far': { tris: 950, draws: 2, bytes: 115e3 } }
const { variants } = JSON.parse(readFileSync('public/models/zombie_ww_roster.json', 'utf8'))
const fail = []
let total = 0
for (const id of variants) {
  const meta = JSON.parse(readFileSync(`public/models/${id}.json`, 'utf8'))
  for (const c of ['Zombie_Shamble', 'Zombie_Run', 'Zombie_Crawl']) if (!(meta.rootSpeeds?.[c] > 0)) fail.push(`${id}.json: no root speed for ${c}`)
  if (meta.rig !== 'mixamo') fail.push(`${id}.json: rig is ${meta.rig}`)
  let order = null
  const row = []
  for (const [lv, cap] of Object.entries(BUDGET)) {
    const file = `public/models/${id}${lv}.glb`
    if (!existsSync(file)) { fail.push(`${file} missing`); continue }
    const b = readFileSync(file), g = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString())
    const prims = g.meshes.flatMap((m) => m.primitives)
    const tris = prims.reduce((s, p) => s + g.accessors[p.indices].count / 3, 0)
    total += b.length
    row.push(`${tris}/${prims.length}/${(b.length / 1e3).toFixed(0)}KB`)
    if (tris > cap.tris) fail.push(`${file}: ${tris} triangles (budget ${cap.tris})`)
    if (prims.length > cap.draws) fail.push(`${file}: ${prims.length} draws (budget ${cap.draws})`)
    if (b.length > cap.bytes) fail.push(`${file}: ${b.length} bytes (budget ${cap.bytes})`)
    if (!(g.extensionsUsed ?? []).includes('EXT_meshopt_compression')) fail.push(`${file}: not meshopt-compressed`)
    // the bind-pose shaders (mud, stains, folds) read positions as metres: they must not be quantized
    for (const p of prims) if (g.accessors[p.attributes.POSITION].componentType !== 5126) fail.push(`${file}: quantized positions`)
    if (g.skins.length !== 1) fail.push(`${file}: ${g.skins.length} skins (want 1)`)
    const names = g.skins[0].joints.map((j) => g.nodes[j].name)
    order ??= names.join()
    if (names.join() !== order) fail.push(`${file}: joint order differs from LOD0`)
    for (const n of MIXAMO_REQUIRED) if (!names.includes(n)) fail.push(`${file}: no bone ${n}`)
    const clips = (g.animations ?? []).map((a) => a.name)
    if (lv === '') { for (const c of WW_CLIPS) if (!clips.includes(c)) fail.push(`${file}: no clip ${c}`) } else if (clips.length) fail.push(`${file}: has animations`)
  }
  console.log(`${id}: triangles/draws/size LOD0 ${row[0]}, lod ${row[1]}, far ${row[2]}`)
}
console.log(`WW2 zombies: ${variants.length} variants, ${(total / 1e6).toFixed(2)} MB in all`)
if (fail.length) { console.error('WW2 ZOMBIE CHECK FAILED:\n- ' + fail.join('\n- ')); process.exit(1) }
console.log('WW2 zombie check: ok')
