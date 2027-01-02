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

// The same torso stays in the beam as the actor dies. It only reveals
// the wall when the bones fall below the beam, regardless of root position.
const standing = { a: { x: 0, y: 0.8, z: -1 }, b: { x: 0, y: 1.32, z: -1 }, radius: 0.17 }
const fallen = { a: { x: 0, y: 0.17, z: -1 }, b: { x: 0, y: 0.17, z: -1.5 }, radius: 0.17 }
const ahead: Vec = [0, 0, -1]
const clear = bounceFrom(chest, ahead)
assert.ok(bounceFrom(chest, ahead, [standing]).intensity < clear.intensity / 2)
assert.deepEqual(bounceFrom(chest, ahead, [fallen]), clear)
const overhead = castHall([0, 1.3, -1.25], [0, -1, 0], [fallen])
near(overhead.distance, 1.3 - 0.34)
near(overhead.normal[1], 1)

// A tilted trunk returns light upwards. Swapping the ends changes nothing.
const tilted = { ...standing, b: { x: 0, y: 1.8, z: -2 } }
for (const segment of [tilted, { ...tilted, a: tilted.b, b: tilted.a }]) {
  const hit = castHall(chest, ahead, [segment])
  near(hit.distance, 1.5 - Math.SQRT2 * tilted.radius)
  near(hit.normal[1], Math.SQRT1_2)
  near(hit.normal[2], Math.SQRT1_2)
}

// Rounded ends, axial rays, collapsed joints and the nearest of two bodies.
const end = castHall([0, 1.42, 0], ahead, [standing])
near(end.distance, 1 - Math.sqrt(standing.radius ** 2 - 0.1 ** 2))
near(end.normal[1], 0.1 / standing.radius)
near(castHall([0, 0.17, 0], ahead, [fallen]).distance, 0.83)
near(castHall([0, 0.17, -2], [0, 0, 1], [fallen]).distance, 0.33)
near(castHall(chest, ahead, [{ ...standing, a: standing.b }]).distance, 1 - Math.sqrt(0.17 ** 2 - 0.02 ** 2))
near(castHall(chest, ahead, [tilted, standing]).distance, 0.83)
near(castHall(chest, [0, 0, 1], [standing]).distance, HALL.near)
near(castHall([0, 1.3, -1], ahead, [standing]).distance, -HALL.end - 1)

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
