import assert from 'node:assert/strict'
import { fatalImpact } from './fatalImpact.ts'

// Shoulder points, a knee and a boot in world space, moving toward +Z.
const pose = new Float32Array([-0.2, 1.4, -4, 0.2, 1.4, -4, 0, 0.5, -4, 0, 0.1, -4])
const forward = { x: 0, y: 0, z: -1 }
function hit(x: number) {
  const now = pose.slice(), last = pose.slice()
  for (let i = 2; i < last.length; i += 3) last[i] -= 1 / 60
  const before = last.slice()
  fatalImpact(now, last, 'torso', { x, y: 1.4, z: -3.9 }, forward)
  assert.deepEqual(now, pose, 'the shot must not teleport a joint')
  assert.deepEqual(last.slice(6), before.slice(6), 'keep the legs moving')
  return [last[2] - before[2], last[5] - before[5]]
}
const center = hit(0), left = hit(-0.13), right = hit(0.13)
assert.equal(center[0], center[1])
assert.deepEqual(left, right.reverse())
assert.ok(left[0] > center[0] && center[0] > left[1] && left[1] > 0)

// A downward hit drives the knee down without lifting or shifting the boot.
const knee = { x: 0, y: 0.5, z: -4 }
const down = pose.slice()
fatalImpact(pose, down, 'limb', knee, { x: 0, y: -1, z: 0 })
assert.ok(down[7] > pose[7])
assert.deepEqual(down.filter((_, i) => i !== 7), pose.filter((_, i) => i !== 7))

// A steep upward hit gives only a fraction of the downward impulse.
const up = pose.slice()
fatalImpact(pose, up, 'limb', knee, { x: 0, y: 1, z: 0 })
assert.ok(up[7] < pose[7] && pose[7] - up[7] < 0.3 * (down[7] - pose[7]))
