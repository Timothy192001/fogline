import assert from 'node:assert/strict'
import { GLARE, dazzle, framing, lensDirt, muzzleScatter, settle } from './glare.ts'
import { FLASHLIGHT, MuzzlePulse } from './lighting.ts'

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

// The glass catches exactly the hall's flash, even if a slow frame
// outlasts the pulse. No torch decay or buildup between shots.
const muzzle = { x: 0.08, y: -0.38, z: 0.89 }
const peak = FLASHLIGHT.muzzleIntensity
for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.075]) {
  const pulse = new MuzzlePulse()
  for (let shot = 0; shot < 3; shot++) {
    pulse.fire()
    for (let t = 0; t < 0.15; t += dt) {
      const light = pulse.advance(dt)
      const glint = muzzleScatter(light, muzzle, false)
      if (!t) assert.equal(glint, 1)
      assert.equal(glint, light / peak)
      assert.equal(muzzleScatter(light, muzzle, true), 0)
    }
    assert.equal(muzzleScatter(pulse.advance(dt), muzzle, false), 0)
  }
}
assert.equal(muzzleScatter(peak * 2, muzzle, false), 1)
assert.equal(muzzleScatter(peak, { ...muzzle, x: -1.2 }, false), framing(-1.2, muzzle.y))
assert.equal(muzzleScatter(peak, { ...muzzle, y: 1.5 }, false), 0)
for (const z of [-1.1, 1.1, Infinity, NaN]) assert.equal(muzzleScatter(peak, { ...muzzle, z }, false), 0)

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
