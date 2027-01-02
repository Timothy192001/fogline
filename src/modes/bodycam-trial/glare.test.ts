import assert from 'node:assert/strict'
import { GLARE, TorchGlare, dazzle, framing, lensDirt, settle } from './glare.ts'

// The partner's torch, at the ranges the hall allows.
const torch = (distance: number, off: number) => dazzle(42, distance, off, 0.31)
assert.ok(torch(1.6, 0) > 0.8 && torch(1.6, 0) <= 1)
assert.ok(torch(6, 0) > 0.1 && torch(6, 0) < torch(3, 0))
// It builds as the beam swings on to the lens, and never jumps.
let last = 0
for (let off = Math.PI / 2; off >= 0; off -= 0.01) {
  const now = torch(2, off)
  assert.ok(now >= last - 1e-9 && now - last < 0.06, `step at ${off}`)
  last = now
}
assert.ok(torch(2, 1.2) > 0 && torch(2, 1.2) < 0.15) // a glint from the side
assert.equal(torch(2, 2), 0) // pointing away
assert.equal(torch(GLARE.worn / 2, 0), 0) // the wearer's own lamp
assert.equal(dazzle(0, 2, 0, 0.31), 0)

// Whole inside the frame, gone soon after leaving it on either axis.
assert.equal(framing(0.9, -1), 1)
assert.ok(framing(-1.2, 0) > 0 && framing(-1.2, 0) < 1)
assert.equal(framing(0, 1 + GLARE.beyond), 0)

// The same swell at 30 and 120 Hz. Slower with reduced motion.
const after = (hz: number, reduced = false) => {
  let level = 0
  for (let i = 0; i < hz / 10; i++) level = settle(level, 1, 1 / hz, reduced)
  return level
}
assert.ok(Math.abs(after(30) - after(120)) < 1e-9)
assert.ok(after(60) > 0.9 && after(60, true) < 0.35)
assert.equal(settle(0.4, 1, 0, false), 0.4)
assert.ok(settle(1, 0, 0.05, false) < 0.6)

// A body crosses the beam while the partner keeps moving. Leave a
// diffuse afterimage where the light was last seen, not on the hidden bulb.
for (const reduced of [false, true]) {
  for (const hz of [30, 60, 120]) {
    const glare = new TorchGlare()
    const dt = 1 / hz
    glare.update(-0.3, 0.1, 1, false, dt, reduced)
    assert.equal(glare.level, 0)
    for (let i = 0; i < hz; i++) glare.update(-0.3, 0.1, 1, true, dt, reduced)
    assert.equal(glare.direct, glare.level)
    const peak = glare.level
    glare.update(0.2, 0.6, 1, false, 0, reduced)
    assert.equal(glare.direct, peak)
    for (let i = 1; i <= hz / 10; i++) glare.update(i / hz, -0.2, 1, false, dt, reduced)
    assert.equal(glare.x, -0.3)
    assert.equal(glare.y, 0.1)
    assert.ok(Math.abs(glare.level - settle(peak, 0, 0.1, reduced)) < 1e-9)
    assert.ok(glare.direct < 0.02 * peak)
    // The first clear probe must not borrow the lingering brightness.
    const faded = glare.direct
    glare.update(0.4, -0.2, 1, true, dt, reduced)
    assert.equal(glare.x, 0.4)
    assert.equal(glare.y, -0.2)
    assert.equal(glare.direct, settle(faded, 1, dt, reduced))
    assert.ok(glare.direct < glare.level)
    glare.update(0, 0, 0, false, 5, reduced)
    assert.equal(glare.level, 0)
    assert.equal(glare.direct, 0)
  }
}

// Mostly clean glass, some dust, and no seam where it repeats.
const side = 128, dirt = lensDirt(side)
assert.equal(dirt.length, side * side * 4)
const dust = dirt.filter((_, i) => i % 4 === 3)
const covered = dust.filter(d => d > 40).length / dust.length
assert.ok(covered > 0.005 && covered < 0.15, `${covered}`)
const jump = (step: (i: number) => [number, number]) => {
  let sum = 0
  for (let i = 0; i < side; i++) { const [a, b] = step(i); sum += Math.abs(dirt[a * 4] - dirt[b * 4]) }
  return sum / side
}
const seam = jump(i => [i * side, i * side + side - 1]), inside = jump(i => [i * side + 40, i * side + 41])
assert.ok(seam < inside * 3 + 4, `${seam} ${inside}`)
