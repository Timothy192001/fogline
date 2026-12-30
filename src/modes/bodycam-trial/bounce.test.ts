import assert from 'node:assert/strict'
import { HALL } from './asylum.ts'
import { BOUNCE, bounceFrom, castHall, follow, received, type Vec } from './bounce.ts'

const near = (a: number, b: number, slack = 1e-6) => assert.ok(Math.abs(a - b) <= slack, `${a} is not ${b}`)
const unit = (x: number, y: number, z: number) => {
  const d = Math.hypot(x, y, z)
  return [x / d, y / d, z / d] as Vec
}
const chest: Vec = [0, 1.3, 0]

// Walls, floor and ceiling face back into the hall.
for (const [way, distance, normal] of [
  [[1, 0, 0], HALL.wall, [-1, 0, 0]], [[0, -1, 0], 1.3, [0, 1, 0]],
  [[0, 1, 0], HALL.height - 1.3, [0, -1, 0]], [[0, 0, 1], HALL.near, [0, 0, -1]],
] as [Vec, number, Vec][]) {
  const hit = castHall(chest, way)
  near(hit.distance, distance)
  assert.deepEqual(hit.normal.map(n => n + 0), normal)
}

// The far doors stand open, the wall beside them does not.
near(castHall(chest, [0, 0, -1]).distance, -HALL.end)
near(castHall([1.5, 1.3, 0], [0, 0, -1]).distance, -HALL.far)
// So does the ward door on the left, while its neighbour is shut.
near(castHall([0, 1.3, -3.9], [-1, 0, 0]).distance, 4.7)
near(castHall([0, 1.3, -0.1], [-1, 0, 0]).distance, HALL.wall)

// Someone in the beam takes the light, unless it passes over their head.
const body = castHall(chest, [0, 0, -1], [{ x: 0, z: -3 }])
near(body.distance, 3 - 0.24)
near(body.normal[2], 1)
near(castHall(chest, unit(0, 0.5, -1), [{ x: 0, z: -3 }]).distance, castHall(chest, unit(0, 0.5, -1)).distance)
near(castHall(chest, [0, 0, -1], [{ x: 0, z: 3 }]).distance, -HALL.end) // behind
near(castHall(chest, [1, 0, 0], [{ x: 0, z: 0 }]).distance, HALL.wall) // around the lens

// The beam only ever gets dimmer with distance past the metered range.
for (let d = 6; d < 18; d += 0.5) assert.ok(received(d) > received(d + 0.5))
assert.ok(received(0) < 7)
assert.equal(received(19), 0)

const down = bounceFrom([0.1, 1.3, 3], [0, 0, -1])
const wall = bounceFrom([-1.2, 1.3, -1], [1, 0, 0])
assert.ok(down.normal[2] > 0.95, 'the far end lights the hall back towards the viewer')
assert.ok(wall.normal[0] < -0.99 && wall.position[0] < HALL.wall)
assert.ok(down.intensity > wall.intensity && wall.intensity > 0.5)

// Every aim gives a finite, warm-tinted lamp inside the building.
for (let yaw = 0; yaw < 6.3; yaw += 0.21) {
  for (const pitch of [-1.48, -0.7, 0, 0.7, 1.48, Math.PI / 2]) {
    for (const [x, z] of [[-1.68, -7.2], [0, 0], [1.68, 4.2]]) {
      const way: Vec = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)]
      const { position, normal, color, intensity } = bounceFrom([x, 1.25, z], way, [{ x: 0, z: -2 }])
      assert.ok(intensity >= 0 && intensity <= BOUNCE.limit)
      near(Math.hypot(...normal), 1)
      near(Math.max(...color), 1)
      assert.ok(color[0] >= color[1] && color[1] >= color[2])
      assert.ok(position[0] > -4.7 && position[0] < HALL.wall && position[1] > 0 && position[1] < HALL.height)
      assert.ok(position[2] > HALL.end && position[2] < HALL.near)
    }
  }
}

// The same settling time at any frame rate.
near(1 - (1 - follow(1 / 60)) ** 2, follow(1 / 30))
assert.equal(follow(0), 0)

// A snap to the other wall must never take the lamp through the lens,
// even at the frame time where a plain exponential averages both normals.
const left = bounceFrom(chest, [-1, 0, 0])
const right = bounceFrom(chest, [1, 0, 0])
const across = right.position[0] - left.position[0]
const alignment = left.normal.reduce((dot, n, i) => dot + n * right.normal[i], 0)
assert.ok(across > 4 && alignment < -0.99)
for (const dt of [1 / 144, 1 / 60, BOUNCE.settle * Math.LN2, 0.075]) {
  assert.equal(follow(dt, across, alignment), 1)
  assert.equal(follow(dt, 0.1, 0.95), follow(dt))
  // Even a distant move along a single wall stays close to the patch.
  for (const distance of [0.1, 0.45, 0.75, BOUNCE.trail, 2, 8, 16]) {
    let last = 1
    for (let i = -100; i <= 100; i++) {
      const k = follow(dt, distance, i / 100)
      assert.ok(k >= follow(dt) && k <= last)
      assert.ok((1 - k) * distance <= BOUNCE.trail + 1e-9)
      last = k
    }
  }
}

// Once capped, a stationary patch settles identically across frame rates.
for (const hz of [15, 30, 60, 120]) {
  let gap = 4
  for (let i = 0; i <= hz / 5; i++) gap *= 1 - follow(1 / hz, gap)
  near(gap, BOUNCE.trail * Math.exp(-0.2 / BOUNCE.settle))
}

// At a steady one radian per second the narrow sample rays switch
// between door frames and the distant ward. Keep the original smoothing.
for (const hz of [30, 60, 144]) {
  let position: readonly number[] = bounceFrom(chest, [Math.sin(0.4), 0, -Math.cos(0.4)]).position
  for (let i = 0; i < hz * 0.8; i++) {
    const yaw = i / hz - 0.4
    const next = bounceFrom(chest, [-Math.sin(yaw), 0, -Math.cos(yaw)]).position
    const distance = Math.hypot(...next.map((v, j) => v - position[j]))
    const k = follow(1 / hz, distance)
    near(k, follow(1 / hz))
    position = position.map((v, j) => v + (next[j] - v) * k)
  }
}
