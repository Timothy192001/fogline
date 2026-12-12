// Step 40: beard maths (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CAST } from './cast.ts'
import { Surface, hrng } from './hair.ts'
import { BEARD, beardMask, growBeard } from './beard.ts'

// offsets from the eye midpoint (m); the slit 6.8 cm below the eyes
const slit = -0.068
const m = (x: number, y: number, z: number, area: 'beard' | 'lip' = 'beard') => beardMask([x, y, z], slit, 1, area)
assert.ok(m(0, -0.11, 0.0) > 0.9, 'the chin')
assert.ok(m(0.05, -0.09, -0.03) > 0.9, 'the jaw')
assert.equal(m(0, 0.0, 0.02), 0, 'the nose bridge')
assert.equal(m(0.03, -0.01, 0.0), 0, 'under the eye')
assert.equal(m(0, slit, 0.01), 0, 'the lips stay clear')
assert.equal(m(0.05, -0.08, -0.15), 0, 'behind the jaw')
assert.equal(m(0, -0.22, -0.04), 0, 'below the throat')
assert.equal(m(0.04, -0.09, 0) , m(-0.04, -0.09, 0), 'symmetric')
// the moustache strip: over the upper lip only
assert.ok(m(0, slit + 0.01, 0, 'lip') > 0.9, 'the upper lip')
assert.equal(m(0, slit - 0.01, 0, 'lip'), 0, 'not the lower lip')
assert.equal(m(0.045, slit + 0.01, 0, 'lip'), 0, 'not past the corners')
// scaled faces scale the mask
assert.ok(beardMask([0, -0.11 * 1.2, 0], slit * 1.2, 1.2) > 0.9)

// a sphere as the face: strands keep off it, short ones hug it, a full beard's free part hangs below
const pts: number[] = [], nrm: number[] = []
const R = 0.1, C = [0, -0.04, -0.09]
for (let i = 0; i < 4000; i++) {
  const u = (i + 0.5) / 4000, th = Math.acos(1 - 2 * u), ph = i * 2.399963
  const n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]
  pts.push(C[0] + n[0] * R, C[1] + n[1] * R, C[2] + n[2] * R); nrm.push(n[0], n[1], n[2])
}
const surf = new Surface(new Float32Array(pts), new Float32Array(nrm), 0.012)
const rootN = [0, -0.4, 0.92] as [number, number, number]
const root: [number, number, number] = [C[0] + rootN[0] * R, C[1] + rootN[1] * R, C[2] + rootN[2] * R]
const short = growBeard(root, rootN, [0, 0, 0], 1, surf, 0.002, 0.014, 0, 4, hrng(5))
assert.equal(short.p.length, 5)
for (const p of short.p) {
  const r = Math.hypot(p[0] - C[0], p[1] - C[1], p[2] - C[2])
  assert.ok(r > R + 0.001 && r < R + 0.012, `short beard hugs the face: ${r}`)
}
const full = growBeard(root, rootN, [0, 0, 0], 1, surf, 0.002, 0.035, 0.04, 8, hrng(6))
assert.ok(full.p[full.p.length - 1][1] < root[1] - 0.03, 'a full beard falls')
for (const p of [...short.t, ...full.t]) assert.ok(Number.isFinite(p[0] + p[1] + p[2]))

// every cast member with a beard entry: stubble is the recipe's
for (const c of CAST) {
  const who = BEARD.cast[c.id]
  if (!who) continue
  const r = JSON.parse(readFileSync(`recipes/blight/${c.id}.json`, 'utf8'))
  assert.equal(who.stubble, Number(r.blight?.stubble ?? 0), `${c.id} stubble`)
}
// styles in use are all defined, and tiers grow
for (const w of Object.values(BEARD.cast)) assert.ok(w.beard === 'none' || BEARD.styles[w.beard], w.beard)
assert.ok(BEARD.tiers.ultra!.cards[0] >= BEARD.tiers.high!.cards[0] && BEARD.tiers.high!.cards[0] >= BEARD.tiers.medium!.cards[0])

console.log('beard tests passed')
