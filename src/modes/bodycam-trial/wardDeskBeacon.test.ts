import assert from 'node:assert/strict'
import { buildAsylum, DOORS, FOOTPRINT, HALL } from './asylum.ts'
import { DESK, LAMP, deskBeacon, deskJoinery } from './wardDeskBeacon.ts'

const wood = deskJoinery()
const bake = deskBeacon()
const left = DESK.x - DESK.width / 2, right = DESK.x + DESK.width / 2
const back = DESK.z - DESK.depth / 2, front = DESK.z + DESK.depth / 2
assert.ok(Math.abs(DESK.z + 13) < 0.25 && back > HALL.end && front < HALL.far)
assert.ok(left > -HALL.wall + 0.3 && right < HALL.wall - 1)
assert.ok(LAMP.x < DESK.x && LAMP.x + LAMP.shade < 0)
assert.ok(LAMP.x - LAMP.shade > left && LAMP.x + LAMP.shade < right)
assert.ok(LAMP.z - LAMP.shade > back && LAMP.z + LAMP.shade < front)
for (const door of DOORS) {
  const gap = Math.abs(door.at - DESK.z) - (door.width + DESK.depth) / 2
  assert.ok(gap > 0.15) // including the side casing
}

// Take the actual tipped bed's limits, including the tube radii.
const iron = buildAsylum().get('iron')!.position
let rail = 0, farEnd = 0
for (let i = 0; i < iron.length; i += 3) {
  const [x, y, z] = iron.slice(i, i + 3)
  if (Math.abs(x) > 1.6 || z >= -9 || z <= -12) continue
  rail = Math.max(rail, y)
  farEnd = Math.min(farEnd, z)
}
assert.ok(rail > 0.8 && farEnd < -10.4)
assert.ok(front < farEnd - 0.65)
for (const { position, color, index } of [wood, bake]) {
  assert.equal(position.length, color.length)
  assert.ok(index.length > 0 && index.every(i => i >= 0 && i < position.length / 3))
  for (let i = 0; i < position.length; i += 3) {
    const [x, y, z] = position.slice(i, i + 3)
    assert.ok(x >= left && x <= right && z >= back && z <= front)
    assert.ok(y >= 0 && y < 1.65)
  }
}

// Project every luminous vertex through the opening. The left leaf swings
// past square, the right one reaches inward. Allow for both stiles, plus
// the pull near the free edge. Rays are straight between the test planes.
const hingeZ = HALL.far - 0.05
const tipZ = hingeZ - 0.85 * Math.sin(0.85)
const tipX = 0.855 - 0.85 * Math.cos(0.85)
let linen = 0, stripe = 0
for (let i = 0; i < bake.position.length; i += 3) {
  const [x, y, z] = bake.position.slice(i, i + 3)
  const [r, g, b] = bake.color.slice(i, i + 3)
  assert.ok(r > g && g > b && b > 0)
  if (r > 1) {
    assert.ok(y > 1.23 && y < 1.5 && x < 0 && g > r * 0.7 && b > r * 0.35)
    linen++
  }
  if (y <= DESK.height && z > front - 0.01 && r > 0.16) {
    assert.ok(y > DESK.height - 0.025 && Math.abs(x - LAMP.x) < 0.4 && b < r * 0.2)
    stripe++
  }

  const at = (eyeX: number, eyeZ: number, plane: number) => eyeX + (x - eyeX) * (eyeZ - plane) / (eyeZ - z)
  if (r > 0.04) {
    for (const eyeZ of [FOOTPRINT.near, 0, -5, FOOTPRINT.far]) {
      const overBed = 1.46 + (y - 1.46) * (eyeZ - farEnd) / (eyeZ - z)
      assert.ok(overBed > rail && y < 2.76)
      assert.ok(Math.abs(at(0, eyeZ, hingeZ)) < 0.82)
      const through = at(0, eyeZ, tipZ)
      assert.ok(through > -0.82 && through < tipX - 0.085)
    }
  }
  // From either side near the threshold even the dim perimeter of the
  // desk projects onto solid wall, outside the entire 1.72 m aperture.
  for (const side of [-1, 1]) {
    assert.ok(side * at(side * 1.5, FOOTPRINT.far, HALL.far) > 0.86)
  }
}
assert.ok(linen > 0 && stripe > 0)
