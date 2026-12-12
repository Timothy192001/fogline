// Step 39: head hair maths (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CAST } from './cast.ts'
import { HEAD_HAIR, hairlineAt, scalpMask, Surface, flowAt, growStrand, braidPath, cardTriangles, hrng, type HairStyle } from './hair.ts'

// the hairline: high at the forehead, down to the sideburn, up over the ear, lowest at the nape; symmetric
assert.ok(hairlineAt(0) > 0.05 && hairlineAt(0) < 0.07)
assert.ok(hairlineAt(1.3) < hairlineAt(0.9))
assert.ok(hairlineAt(1.7) > hairlineAt(1.3), 'over the ear, above it')
assert.ok(hairlineAt(Math.PI) < -0.06)
assert.equal(hairlineAt(-1.1), hairlineAt(1.1))

// masks (offsets from the eye midpoint, metres): forehead skin no, crown yes, the nape below the line no
const at = (x: number, y: number, z: number, st: HairStyle = 'cropped', s = 1) => scalpMask([x, y, z], s, st)
assert.equal(at(0, 0.02, 0.0), 0, 'the forehead')
assert.equal(at(0, 0.12, -0.08), 1, 'the crown')
assert.equal(at(0, -0.1, -0.17), 0, 'the neck')
assert.equal(at(0, -0.04, -0.17), 1, 'the back of the head')
// balding: the crown goes, the back stays
assert.ok(at(0, 0.12, -0.08, 'balding') < 0.05)
assert.equal(at(0, -0.04, -0.17, 'balding'), 1)
// scaled heads scale the mask
assert.equal(at(0, 0.12 * 1.2, -0.08 * 1.2, 'cropped', 1.2), 1)

// a sphere of points as the head: strands keep off it and lie along it
const pts: number[] = [], nrm: number[] = []
const R = 0.1, C = [0, 0.03, -0.085]
for (let i = 0; i < 4000; i++) {
  const u = (i + 0.5) / 4000, th = Math.acos(1 - 2 * u), ph = i * 2.399963
  const n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]
  pts.push(C[0] + n[0] * R, C[1] + n[1] * R, C[2] + n[2] * R); nrm.push(n[0], n[1], n[2])
}
const surf = new Surface(new Float32Array(pts), new Float32Array(nrm), 0.012)
const near = surf.nearest([0, 0.135, -0.085])!
assert.ok(near && Math.abs(near.q[1] - 0.13) < 0.01 && near.n[1] > 0.9)
const out = surf.keepOut([0, 0.12, -0.085], 0.005)
assert.ok(out.p[1] > 0.134, `pushed out ${out.p[1]}`)
const e: [number, number, number] = [0, 0, 0]
const rootN: [number, number, number] = [0, 1, 0]
const st = growStrand([0, 0.13, -0.085], rootN, e, 1, 'cropped', surf, 0.004, 0.04, 6, hrng(3))
assert.equal(st.p.length, 7)
for (const p of st.p) {
  const r = Math.hypot(p[0] - C[0], p[1] - C[1], p[2] - C[2])
  assert.ok(r > R + 0.002 && r < R + 0.02, `short hair hugs the head: ${r}`)
}
// loose hair falls once past the head
const lo = growStrand([0.06, 0.07, -0.12], [0.6, 0.5, -0.6], e, 1, 'windblown', surf, 0.004, 0.3, 12, hrng(4))
assert.ok(lo.p[lo.p.length - 1][1] < -0.1, `long hair falls: ${lo.p[lo.p.length - 1][1]}`)
// the flow: away from the crown (cropped), toward the tie (tied)
const f1 = flowAt([0, 0.1, -0.02], e, 1, 'cropped')
assert.ok(f1[2] > 0, 'the front lies forward')
const f2 = flowAt([0, 0.1, -0.02], e, 1, 'tied')
assert.ok(f2[2] < 0, 'tied hair is combed back')

// braids: three strands, distinct, round the axis within the radius
const axis: [number, number, number][] = Array.from({ length: 20 }, (_, i) => [0, -i * 0.01, -0.17])
const b0 = braidPath(axis, [1, 0, 0], 0.01, 0.045, 0), b1 = braidPath(axis, [1, 0, 0], 0.01, 0.045, 1)
assert.equal(b0.length, 20)
let apart = 0
for (let i = 0; i < 20; i++) { apart = Math.max(apart, Math.hypot(b0[i][0] - b1[i][0], b0[i][2] - b1[i][2])); assert.ok(Math.hypot(b0[i][0], b0[i][2] + 0.17) <= 0.0101) }
assert.ok(apart > 0.005)

// budgets: phones far under the people budget; no style's cards above 12k triangles on Ultra
for (const style of Object.keys(HEAD_HAIR.styles) as HairStyle[]) {
  assert.ok(cardTriangles(style, 'medium') <= 2000, `${style} medium ${cardTriangles(style, 'medium')}`)
  assert.ok(cardTriangles(style, 'high') <= 6000, `${style} high ${cardTriangles(style, 'high')}`)
  assert.ok(cardTriangles(style, 'ultra') <= 12000, `${style} ultra ${cardTriangles(style, 'ultra')}`)
  assert.equal(cardTriangles(style, 'low'), 0)
}

// every cast member has a style, all eight styles are worn, and the colours are the recipes'
const worn = new Set<string>()
for (const c of CAST) {
  const r = JSON.parse(readFileSync(`recipes/blight/${c.id}.json`, 'utf8'))
  const entry = HEAD_HAIR.cast[r.id]
  assert.ok(entry, `no hair for ${r.id}`)
  assert.equal(entry[1].toLowerCase(), String(r.makehuman.hair_color).toLowerCase(), `${r.id} colour`)
  worn.add(entry[0])
}
assert.equal(worn.size, 8, `styles worn: ${[...worn]}`)

console.log('hair tests passed')
