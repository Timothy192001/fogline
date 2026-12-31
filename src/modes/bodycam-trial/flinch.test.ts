import assert from 'node:assert/strict'
import { flinchPose } from './flinch.ts'

function angles(age: number) {
  const pose = flinchPose(age)
  if (!pose) return { chest: 0, head: 0, twist: 0 }
  const chest = pose.lower + pose.upper
  return { chest, head: chest + pose.neck, twist: pose.twist }
}

// The first frame should show impact without jumping to the full bend.
// The neck resists initially, then the head follows the recovering shoulders.
assert.deepEqual(angles(0), { chest: 0, head: 0, twist: 0 })
const first = angles(1 / 60)
assert.ok(first.chest > 0 && first.chest < 0.12 && first.twist > 0)
assert.ok(Math.abs(first.head) < 1e-9)
assert.ok(angles(0.075).chest > angles(0.1).chest)
assert.ok(angles(0.075).head < angles(0.1).head)
assert.ok(angles(0.18).head > angles(0.18).chest)
assert.equal(flinchPose(0.26), null)
assert.equal(flinchPose(1), null)

// The pistol can fire again after 150 ms. Even aligned hits must stay
// within a single flinch's range, including on slow frames.
for (const hz of [15, 30, 60, 120, 144]) {
  let peak = 0
  for (let frame = 0; frame <= hz / 2; frame++) {
    const age = frame / hz
    const a = angles(age), b = angles(age - 0.15)
    peak = Math.max(peak, a.chest)
    assert.ok(a.chest + b.chest <= 0.53)
    assert.ok(a.head + b.head <= 0.36)
    assert.ok(a.twist + b.twist <= 0.56)
  }
  assert.ok(peak > 0.49, 'a low frame rate still catches the flinch')
}
