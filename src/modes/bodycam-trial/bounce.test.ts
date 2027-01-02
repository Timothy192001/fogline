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

// The same openings admit light through the gap but return it off the
// angled wood. Check all three leaves, including the nearly edge-on left one.
const right: Vec = [0.55, 1.3, -7], forward: Vec = [0, 0, -1]
for (const [from, way, distance] of [
  [right, forward, 1.397],
  [[0, 1.3, -5], unit(-0.27, 0, -1), 3.432],
  [[0, 1.3, -4.17], [-1, 0, 0], 2.769],
] as [Vec, Vec, number][]) {
  const hit = castHall(from, way)
  near(hit.distance, distance, 0.001)
  near(Math.hypot(...hit.normal), 1)
  assert.ok(hit.normal[0] * way[0] + hit.normal[2] * way[2] < 0)
  assert.deepEqual(hit.tint, castHall(chest, [0, 0, 1]).tint)
}
near(castHall(right, forward, [], false).distance, 12) // scaffold has no leaves
near(castHall(right, forward, [{ x: 0.55, z: -7.8 }]).distance, 0.56)
near(castHall([0.55, 2.75, -7], forward).distance, 12) // just above the door
assert.ok(bounceFrom(right, forward).intensity < bounceFrom(right, forward, [], false).intensity)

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
