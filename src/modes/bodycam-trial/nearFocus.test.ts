import assert from 'node:assert/strict'
import { HALL } from './asylum.ts'
import { FOCUS, blurRadius, focusSpiral, focusTaps, gatherWeight } from './nearFocus.ts'

// The room is sharp from arm's length to the far doors.
for (const metres of [FOCUS.sharp, 0.6, 1, 5, HALL.near - HALL.far]) assert.equal(blurRadius(metres), 0)
// Nearer is always softer, with no jump where it starts, up to the limit.
let last = 0
for (let cm = 45; cm >= 1; cm--) {
  const radius = blurRadius(cm / 100)
  assert.ok(radius >= last && radius <= FOCUS.limit, `${cm} cm`)
  last = radius
}
assert.ok(blurRadius(FOCUS.sharp - 0.001) < 1e-5)
assert.equal(last, FOCUS.limit)
assert.equal(blurRadius(0), FOCUS.limit)
assert.equal(blurRadius(-0.01), FOCUS.limit) // a sleeve behind the lens

// Depths of the visible viewmodel, in a 1080-line picture. The arms melt, the
// rear sight softens, and the muzzle is still there to point with.
const pixels = (metres: number) => 1080 * blurRadius(metres)
assert.ok(pixels(0.09) > 9, 'sleeve')
assert.ok(pixels(0.17) > 3 && pixels(0.17) < 6, 'rear sight')
assert.ok(pixels(0.35) < 1, 'muzzle')

// Low quality pays nothing. A desktop on High gets the smoothest discs.
assert.equal(focusTaps('low'), 0)
assert.ok(focusTaps('auto') > 0 && focusTaps('auto') < focusTaps('high'))

for (const quality of ['auto', 'medium', 'high']) {
  const taps = focusTaps(quality), spiral = focusSpiral(taps)
  assert.equal(spiral.length, taps)
  for (const [x, y] of spiral) assert.ok(Math.hypot(x, y) < 1)
  // Balanced round the centre, so the picture does not shift as it softens.
  const [cx, cy] = [0, 1].map(axis => spiral.reduce((sum, p) => sum + p[axis], 0) / taps)
  assert.ok(Math.hypot(cx, cy) < 0.05, `${quality} leans ${cx}, ${cy}`)
  // Something that fills the picture stays fully covered at every radius. The
  // finish pass doubles coverage, so half is already opaque.
  for (let r = 0.1; r <= 1; r += 0.01) {
    const covered = gatherWeight(r * FOCUS.limit, taps)
    assert.ok(covered > 0.5 && covered < 1.6, `${quality} radius ${r.toFixed(2)} covers ${covered}`)
  }
}
console.log('bodycam near focus tests passed')
