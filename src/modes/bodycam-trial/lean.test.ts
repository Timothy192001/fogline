import assert from 'node:assert/strict'
import { FOOTPRINT } from './asylum.ts'
import { BOUNDS, LEAN, makeLean, roomBeside, type LeanPose } from './lean.ts'

const middle = { x: 0, z: 0 }
const near = (a: number, b: number, by: number, why?: string) => assert.ok(Math.abs(a - b) <= by, `${why ?? ''} ${a} vs ${b}`)

function hold(want: number, seconds: number, hz = 60, at = middle, yaw = 0, reduced = false, lean = makeLean()) {
  let pose: LeanPose = { x: 0, z: 0, up: 0, roll: 0 }
  for (let i = 0; i < Math.round(seconds * hz); i++) pose = lean(want, at, yaw, 1 / hz, reduced)
  return pose
}

// Never asked to lean, the camera is left exactly alone.
assert.deepEqual(hold(0, 1), { x: 0, z: 0, up: -0, roll: -0 })

// Right goes right and tilts right. Left mirrors it.
const right = hold(1, 1.5), left = hold(-1, 1.5)
near(right.x, LEAN.reach, 1e-3)
near(right.roll, -LEAN.roll, 1e-3)
near(right.up, -LEAN.drop, 1e-3)
near(left.x, -right.x, 1e-9)
near(left.roll, -right.roll, 1e-9)
near(left.up, right.up, 1e-9)

// Quick, but a body and not a switch: most of the way in a third of a second.
assert.ok(hold(1, 1 / 60).x < 0.02)
assert.ok(hold(1, 0.33).x > 0.8 * LEAN.reach)

// The same path at any frame rate.
for (const hz of [20, 40, 120]) {
  for (const t of [0.1, 0.2, 0.5]) {
    const a = hold(1, t, hz), b = hold(1, t, 240)
    near(a.x, b.x, 1e-9, `${hz} Hz`)
    near(a.roll, b.roll, 1e-9, `${hz} Hz`)
  }
}

// Letting go comes back to exactly nothing, and a paused frame moves nothing.
{
  const lean = makeLean()
  const out = hold(1, 0.2, 60, middle, 0, false, lean)
  assert.deepEqual(lean(1, middle, 0, 0, false), out)
  const back = hold(0, 3, 60, middle, 0, false, lean)
  assert.ok(!back.x && !back.z && !back.up && !back.roll)
}

// The camera swings past once, by a few percent.
{
  const lean = makeLean()
  let most = 0
  for (let i = 0; i < 120; i++) most = Math.max(most, -lean(1, middle, 0, 1 / 60, false).roll)
  assert.ok(most > 1.02 * LEAN.roll && most < 1.1 * LEAN.roll)
}

// Room to a wall is measured along the lean. Facing -Z, right is +X.
near(roomBeside({ x: 1, z: 0 }, 1, 0), BOUNDS.x - 1, 1e-9)
near(roomBeside({ x: 1, z: 0 }, -1, 0), BOUNDS.x + 1, 1e-9)
// Up against the right wall there is nowhere to go, but out from it there is.
const wall = { x: FOOTPRINT.x, z: 0 }
assert.ok(hold(1, 1, 60, wall).x <= 0.04 + 1e-9)
assert.ok(-hold(1, 1, 60, wall).roll < 0.15 * LEAN.roll)
near(hold(-1, 1.5, 60, wall).x, -LEAN.reach, 1e-3)

// It follows the way the wearer faces: looking down +X, right is +Z.
near(hold(1, 1.5, 60, middle, -Math.PI / 2).z, LEAN.reach, 1e-3)

// Walk and turn anywhere with a lean held, changed or let go. The lens
// stays in bounds, and nothing jumps.
{
  // A swing right across peaks at 2.7 m/s. Turning carries the lens round at 3 rad/s.
  const most = (2.7 + 3 * LEAN.reach) / 60
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const lean = makeLean()
  const p = { x: 0, z: 0 }
  let yaw = 0, spin = 0, vx = 0, vz = 0, want = 0, last: LeanPose = { x: 0, z: 0, up: 0, roll: 0 }
  for (let i = 0; i < 40000; i++) {
    if (i % 40 === 0) {
      want = Math.floor(random() * 3) - 1
      spin = (random() - 0.5) * 6
      vx = (random() - 0.5) * 3.7
      vz = (random() - 0.5) * 3.7
    }
    yaw += spin / 60
    p.x = Math.min(FOOTPRINT.x, Math.max(-FOOTPRINT.x, p.x + vx / 60))
    p.z = Math.min(FOOTPRINT.near, Math.max(FOOTPRINT.far, p.z + vz / 60))
    const pose = lean(want, p, yaw, 1 / 60, false)
    const x = p.x + pose.x, z = p.z + pose.z
    assert.ok(Math.abs(x) <= BOUNDS.x + 1e-9 && z <= BOUNDS.near + 1e-9 && z >= BOUNDS.far - 1e-9)
    assert.ok(Math.hypot(pose.x - last.x, pose.z - last.z) < most, `jumps ${JSON.stringify([last, pose])}`)
    assert.ok(Math.abs(pose.roll - last.roll) < 0.06, `roll jumps ${last.roll} to ${pose.roll}`)
    last = pose
  }
}

// Reduced motion still leans out to look, with a trace of the tilt.
const calm = hold(1, 1.5, 60, middle, 0, true)
near(calm.x, right.x, 1e-9)
near(calm.roll, 0.16 * right.roll, 1e-9)

console.log('bodycam trial lean tests passed')
