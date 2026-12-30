import assert from 'node:assert/strict'
import { driveLegs } from './legs.ts'

const walk = 1.85, sprint = 3.6

/** Seconds and metres until `done`, or fail after three seconds. */
function run(v: { x: number; z: number }, want: [number, number], hz: number, done: (v: { x: number; z: number }) => boolean) {
  let time = 0, x = 0, z = 0
  while (!done(v)) {
    driveLegs(v, want[0], want[1], 1 / hz)
    time += 1 / hz
    x += v.x / hz
    z += v.z / hz
    assert.ok(time < 3, 'never arrived')
  }
  return { time, x, z }
}
const speed = (v: { x: number; z: number }) => Math.hypot(v.x, v.z)

// A step off answers quickly. A sprint has to be built up to.
const off = run({ x: 0, z: 0 }, [0, -walk], 240, v => speed(v) > 0.9 * walk)
assert.ok(off.time > 0.2 && off.time < 0.35, `walk in ${off.time}`)
const away = run({ x: 0, z: 0 }, [0, -sprint], 240, v => speed(v) > 0.9 * sprint)
assert.ok(away.time > 0.5 && away.time < 0.85, `sprint in ${away.time}`)

// Letting go at a run carries on for a stride. At a walk it is under a foot.
const skid = run({ x: 0, z: -sprint }, [0, 0], 240, v => speed(v) < 0.02)
assert.ok(-skid.z > 0.5 && -skid.z < 0.8, `ran on ${-skid.z}`)
const halt = run({ x: 0, z: -walk }, [0, 0], 240, v => speed(v) < 0.02)
assert.ok(-halt.z < 0.25, `walked on ${-halt.z}`)

// Turning hard at a run swings wide and scrubs off speed, then recovers it.
const corner = { x: 0, z: -sprint }
let slowest = sprint
for (let i = 0; i < 480; i++) {
  driveLegs(corner, sprint, 0, 1 / 240)
  slowest = Math.min(slowest, speed(corner))
  assert.ok(speed(corner) <= sprint + 1e-9)
}
assert.ok(slowest > 2.3 && slowest < 3.2, `cornered at ${slowest}`)
assert.ok(Math.hypot(corner.x - sprint, corner.z) < 0.01)

// It never overshoots, always arrives, and stays put once there.
for (const from of [[0, 0], [sprint, 0], [-sprint, 0], [1, -3]]) {
  for (const want of [[0, 0], [0, walk], [sprint, 0], [-1.2, 1.4]] as [number, number][]) {
    const v = { x: from[0], z: from[1] }
    let gap = Math.hypot(want[0] - v.x, want[1] - v.z)
    for (let i = 0; i < 180; i++) {
      driveLegs(v, want[0], want[1], 1 / 60)
      const now = Math.hypot(want[0] - v.x, want[1] - v.z)
      assert.ok(now <= gap + 1e-9)
      gap = now
    }
    assert.ok(gap < 0.01, `${from} to ${want} left ${gap}`)
  }
}

// The same ground at any frame rate, down to the host's longest frame.
for (const want of [walk, sprint]) {
  const reach = [1 / 0.075, 30, 60, 144].map(hz => {
    const v = { x: 0, z: 0 }
    for (let i = 0; i < Math.round(1.2 * hz); i++) driveLegs(v, 0, -want, 1 / hz)
    return speed(v)
  })
  for (const s of reach) assert.ok(Math.abs(s - reach[3]) < 0.02, `${want}: ${reach}`)
}

// No time, no movement. Straight and side steps mirror each other.
const still = { x: 0.4, z: -1 }
driveLegs(still, 3, 3, 0)
assert.deepEqual(still, { x: 0.4, z: -1 })
const left = { x: 0, z: -2 }, right = { x: 0, z: -2 }
for (let i = 0; i < 20; i++) {
  driveLegs(left, -walk, 0, 1 / 60)
  driveLegs(right, walk, 0, 1 / 60)
}
assert.ok(Math.abs(left.x + right.x) < 1e-9 && Math.abs(left.z - right.z) < 1e-9)
