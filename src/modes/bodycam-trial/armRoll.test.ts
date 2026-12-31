import assert from 'node:assert/strict'
import { ARM_ROLL, shoulderRoll, within } from './armRoll.ts'

// Bounded, untouched inside the limit, and continuous right round.
let last = within(-7, 1.5)
for (let a = -7; a <= 7; a += 0.01) {
  const now = within(a, 1.5)
  assert.ok(Math.abs(now) <= 1.5 + 1e-9 && Math.abs(now - last) < 0.02, `snaps at ${a}`)
  if (Math.abs(a) < 1.5) assert.ok(Math.abs(now - a) < 1e-9)
  last = now
}

// A bent elbow is put right first. A straight arm helps with the palm instead.
assert.ok(shoulderRoll(0.8, 0, Math.PI / 2) > 0.4)
assert.ok(Math.abs(shoulderRoll(0, 1, Math.PI / 2)) < 1e-9)
assert.ok(Math.abs(shoulderRoll(2, 0, 0)) < 1e-9)
assert.ok(shoulderRoll(0, 1, 0) > 0.4)

// Whatever is asked, the shoulder stays in range and never jumps as the bend or
// the palm goes round behind, and the wrist's own share stays small.
for (const flex of [0, 0.4, 1.2, 2.4]) for (const other of [-3, -1, 0, 2]) {
  let hinge = shoulderRoll(-Math.PI, other, flex), palm = shoulderRoll(other, -Math.PI, flex)
  for (let a = -Math.PI; a <= Math.PI + 0.01; a += 0.01) {
    const h = shoulderRoll(a, other, flex), p = shoulderRoll(other, a, flex)
    for (const [now, was] of [[h, hinge], [p, palm]]) {
      assert.ok(Math.abs(now) <= ARM_ROLL.shoulder && Math.abs(now - was) < 0.04, `at ${a}, flex ${flex}`)
    }
    hinge = h
    palm = p
  }
}
assert.ok((1 - ARM_ROLL.forearm) * ARM_ROLL.palm < 0.5, 'the wrist is never wrung')
console.log('Bodycam arm roll tests passed')
