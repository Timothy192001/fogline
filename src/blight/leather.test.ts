// Step 49: leather (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import * as THREE from 'three'
import { LEATHERS, LEATHER_NAMES, LEATHER, stitchAt, leatherPiece } from './leather.ts'
import { TEXTURE_SETS } from './textures.ts'

assert.deepEqual(LEATHER_NAMES.sort(), ['black_worn', 'rawhide', 'veg_tan'])
assert.ok('fab_leather' in TEXTURE_SETS)
for (const tier of ['low', 'medium', 'high']) for (const k of ['col', 'nrm', 'orm']) for (const ext of ['ktx2', 'webp'])
  assert.ok(existsSync(`public/blight/textures/${tier}/fab_leather_${k}.${ext}`), `${tier} fab_leather_${k}.${ext}`)
for (const n of LEATHER_NAMES) {
  const f = LEATHERS[n]
  assert.ok(f.polish < 1, `${n}: rubbed places are shinier`)
  assert.ok(f.edge.rough < f.rough, `${n}: burnished edge glossier than the face`)
}
// black leather wears through to brown at the edges; veg-tan darkens
assert.ok(new THREE.Color(LEATHERS.black_worn.edge.color).getHSL({ h: 0, s: 0, l: 0 }).l > new THREE.Color(LEATHERS.black_worn.tint).getHSL({ h: 0, s: 0, l: 0 }).l)
assert.ok(new THREE.Color(LEATHERS.veg_tan.edge.color).getHSL({ h: 0, s: 0, l: 0 }).l < new THREE.Color(LEATHERS.veg_tan.tint).getHSL({ h: 0, s: 0, l: 0 }).l)

// stitching sits on the inset line, in dashes, all round the piece; none mid-piece
const W = 0.25, H = 0.25, I = LEATHER.stitchInset
let threads = 0
for (let k = 0; k < 400; k++) threads += stitchAt(k / 400 * W, I, W, H).thread
const duty = threads / 400
assert.ok(Math.abs(duty - LEATHER.stitchDuty) < 0.08, `stitch duty ${duty}`)
assert.equal(stitchAt(W / 2, H / 2, W, H).groove, 0)
assert.equal(stitchAt(W / 2, H / 2, W, H).thread, 0)
assert.ok(stitchAt(I, H / 2, W, H).groove > 0.9, 'left edge has its line')
assert.ok(stitchAt(W - I, H / 2, W, H).groove > 0.9, 'right edge has its line')
// stitches about 4 mm, 6 per inch
assert.ok(LEATHER.stitchLen > 0.003 && LEATHER.stitchLen < 0.006)

// piece coordinates in metres
const g = leatherPiece(new THREE.PlaneGeometry(0.6, 0.04, 2, 1), 0.6, 0.04)
const a = g.getAttribute('bfPiece')
let mx = 0, my = 0
for (let i = 0; i < a.count; i++) { mx = Math.max(mx, a.getX(i)); my = Math.max(my, a.getY(i)) }
assert.ok(Math.abs(mx - 0.6) < 1e-6 && Math.abs(my - 0.04) < 1e-6)
console.log('leather tests passed')
