// Step 41: face maths (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { FACE, openingProfile, smoothLine, fillLine, lineAt, lidWeight, browWeight, Blinker, Breath, expression, frng } from './face.ts'

// a synthetic eye: ball radius 12 mm at the origin; skin points on a 13 mm shell in front, with an opening between
// y = -4 mm and +2 mm (narrowing toward the corners)
const r = 0.012
const pts: [number, number, number][] = []
const topAt = (x: number) => 0.002 - 0.004 * (x / r) ** 2, botAt = (x: number) => -0.004 + 0.003 * (x / r) ** 2
for (let x = -0.016; x <= 0.016; x += 0.001) for (let y = -0.015; y <= 0.015; y += 0.0007) {
  if (Math.abs(x) < r * 1.0 && y > botAt(x) && y < topAt(x)) continue
  const z2 = 0.013 ** 2 - x * x - y * y
  if (z2 > 0) pts.push([x, y, Math.sqrt(z2)])
}
const e = { centre: [0, 0, 0] as [number, number, number], radius: r }
const op = openingProfile(pts, e)
const mid = Math.floor(FACE.bins / 2)
assert.ok(Math.abs(op.top[mid] - 0.002) < 0.001, `top ${op.top[mid]}`)
assert.ok(Math.abs(op.bottom[mid] + 0.004) < 0.001, `bottom ${op.bottom[mid]}`)
const top = smoothLine(op.top, 0.003), bottom = smoothLine(op.bottom, -0.003), front = smoothLine(op.front, r)
assert.ok(top[mid] > top[0] && top[mid] > top[FACE.bins - 1], 'the upper lid arches')
// fill and sample
assert.deepEqual(fillLine([NaN, 1, NaN, 3, NaN], 0), [1, 1, 2, 3, 3])
assert.deepEqual(fillLine([NaN, NaN], 7), [7, 7])
assert.equal(lineAt([0, 1, 2], 0, 1), 1)
// the lid weight: full at the lid's edge mid-eye, none below it, fading to the crease and the corners
const L = { top, bottom, front }
const close = Math.atan2(top[mid], front[mid]) - Math.atan2(bottom[mid], front[mid]) + FACE.lidOverlap
const edge = top[mid]
assert.ok(lidWeight([0, edge + 0.0003, 0.012], r, L, close) > 0.95, 'the edge')
assert.equal(lidWeight([0, edge - 0.002, 0.012], r, L, close), 0, 'below the edge')
assert.equal(lidWeight([0, edge + 0.0125, 0.008], r, L, close), 0, 'past the crease')
assert.ok(lidWeight([0.016, topAt(0.016) + 0.0003, 0.006], r, L, close) < 0.05, 'the corner')
assert.equal(lidWeight([0, edge + 0.001, -0.004], r, L, close), 0, 'behind the ball')
// brows: on the brow line, not on the cheek, fading outward
assert.ok(browWeight([0, FACE.browUp * r, 0.01], 0, r) > 0.9)
assert.equal(browWeight([0, -0.01, 0.01], 0, r), 0)
assert.ok(browWeight([-0.02, FACE.browUp * r, 0.01], -0.02, r) < browWeight([0, FACE.browUp * r, 0.01], 0, r))

// blinks: every 2-6 s (some double), shut fully, open again, ~0.25 s each
const b = new Blinker(frng(4))
let blinks = 0, shut = 0, was = 0, peak = 0
for (let t = 0; t < 120; t += 1 / 120) {
  const k = b.update(1 / 120)
  if (k > 0.5 && was <= 0.5) blinks++
  if (k > 0.5) shut += 1 / 120
  peak = Math.max(peak, k); was = k
}
assert.equal(peak, 1)
assert.ok(blinks >= 120 / 6 && blinks <= 120 / 2 * 1.4, `blinks in 2 min: ${blinks}`)
assert.ok(shut / blinks > 0.05 && shut / blinks < 0.25, `shut per blink ${shut / blinks}`)
b.now()
assert.ok(b.update(0.05) > 0.4, 'a flinch blinks now')

// breathing: 15 a minute at rest, faster winded; one breath out each
const br = new Breath()
let outs = 0
for (let t = 0; t < 60; t += 1 / 60) if (br.update(1 / 60, 0).out) outs++
assert.ok(outs >= 14 && outs <= 16, `breaths at rest ${outs}`)
outs = 0
for (let t = 0; t < 60; t += 1 / 60) if (br.update(1 / 60, 1).out) outs++
assert.ok(outs >= 40, `breaths winded ${outs}`)

// expressions: none at rest; fear raises the brows and widens; effort lowers and pulls in; mixes stay in range
const rest = expression({ effort: 0, pain: 0, fear: 0, winded: 0 })
assert.deepEqual(rest, { squint: 0, wide: 0, brow: 0, tilt: 0, pull: 0, jaw: 0 })
const fear = expression({ effort: 0, pain: 0, fear: 1, winded: 0 })
assert.ok(fear.brow > 0.9 && fear.wide > 0 && fear.squint === 0)
const eff = expression({ effort: 1, pain: 0, fear: 0, winded: 0 })
assert.ok(eff.brow < 0 && eff.pull === 1 && eff.squint > 0)
const all = expression({ effort: 1, pain: 1, fear: 1, winded: 1 })
for (const v of Object.values(all)) assert.ok(v >= -1 && v <= 1)

console.log('face tests passed')
