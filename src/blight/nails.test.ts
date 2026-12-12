// Step 32: every built cast model has raised nail plates (mh_nails) on its full levels only, inside the budget,
// and all geometry in the full files is meshopt-compressed (tools/blight/split-views.mjs runs before compress).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { CAST } from './cast.ts'

type Glb = { materials?: { name: string }[]; meshes: { primitives: { material?: number; indices?: number }[] }[]; accessors: { count: number }[]; images?: { bufferView?: number }[]; bufferViews: { extensions?: Record<string, unknown> }[] }
function glbJson(path: string): Glb {
  const b = fs.readFileSync(path)
  const len = b[12] | (b[13] << 8) | (b[14] << 16) | (b[15] << 24)
  return JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + len))) as Glb
}
const nailTris = (j: Glb): number => {
  const m = (j.materials ?? []).findIndex((x) => x.name === 'mh_nails')
  let t = 0
  for (const me of j.meshes) for (const p of me.primitives) if (p.material === m && m >= 0 && p.indices !== undefined) t += j.accessors[p.indices].count / 3
  return t
}

for (const c of CAST) {
  const dir = 'public/blight/models/'
  for (const f of [`${c.id}.glb`, `${c.id}_2k.glb`, `${c.id}_4k.glb`]) {
    if (!fs.existsSync(dir + f)) continue
    const j = glbJson(dir + f)
    const t = nailTris(j)
    assert.ok(t > 0 && t <= 600, `${f}: ${t} nail triangles`)
    const imgs = new Set((j.images ?? []).map((i) => i.bufferView))
    const raw = j.bufferViews.filter((v, i) => !imgs.has(i) && !v.extensions?.EXT_meshopt_compression).length
    assert.equal(raw, 0, `${f}: ${raw} uncompressed geometry views`)
  }
  for (const f of [`${c.id}.lod.glb`, `${c.id}.far.glb`]) assert.equal(nailTris(glbJson(dir + f)), 0, `${f} has nails`)
}
console.log('nails tests passed')
