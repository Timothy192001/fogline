// Step 51: plate and steel (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import * as THREE from 'three'
import { PLATE, rustCover, rustStages, breastplateGeometry, rivetGeometry } from './plate.ts'
import { TEXTURE_SETS } from './textures.ts'

for (const set of ['plate', 'rust']) {
  assert.ok(set in TEXTURE_SETS, set)
  for (const tier of ['low', 'medium', 'high']) for (const k of ['col', 'nrm', 'orm']) for (const ext of ['ktx2', 'webp'])
    assert.ok(existsSync(`public/blight/textures/${tier}/${set}_${k}.${ext}`), `${tier} ${set}_${k}.${ext}`)
}
// rust: none when clean; dents (low field) rust before flat steel; more amount, more cover
assert.equal(rustCover(0.1, 0), 0)
assert.ok(rustCover(0.1, PLATE.rust.watch) > rustCover(0.6, PLATE.rust.watch), 'dents first')
assert.ok(rustCover(0.5, PLATE.rust.dead_knight) > rustCover(0.5, PLATE.rust.watch))
assert.ok(rustCover(0.5, 1) > 0.95)
// the Watch's light rust stays a bloom; the Dead Knight's pits and flakes
assert.equal(rustStages(PLATE.rust.watch).pitting, 0)
assert.equal(rustStages(PLATE.rust.watch).flaking, 0)
assert.ok(rustStages(PLATE.rust.dead_knight).pitting > 0.99)
assert.ok(rustStages(PLATE.rust.dead_knight).flaking > 0.5)
assert.ok(PLATE.rust.watch < PLATE.rust.dead_knight)
// geometry: a breastplate bulges forward with its ridge on the centre line; piece coords span the plate
const g = breastplateGeometry(0.38, 0.46, 16)
g.computeBoundingBox()
const bb = g.boundingBox!
assert.ok(bb.max.z > 0.08 && bb.min.z >= 0)
const pc = g.getAttribute('bfPiece')
let mx = 0, my = 0
for (let i = 0; i < pc.count; i++) { mx = Math.max(mx, pc.getX(i)); my = Math.max(my, pc.getY(i)) }
assert.ok(Math.abs(mx - 0.38) < 1e-6 && Math.abs(my - 0.46) < 1e-6)
const r = rivetGeometry(); r.computeBoundingBox()
assert.ok(r.boundingBox!.max.z <= PLATE.rivet.height + 1e-6 && r.boundingBox!.min.z >= -1e-6, 'domed head on +z')
assert.ok(r.getAttribute('bfPiece'))
assert.ok(new THREE.Color(PLATE.tint).getHSL({ h: 0, s: 0, l: 0 }).s < 0.15, 'steel is near-neutral')
console.log('plate tests passed')
