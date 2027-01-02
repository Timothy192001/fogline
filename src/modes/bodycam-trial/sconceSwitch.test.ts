import assert from 'node:assert/strict'
import { buildAsylum, HALL, LAMPS, RIBS } from './asylum.ts'
import { buildSwitch, switchPlacement, type SwitchWall } from './sconceSwitch.ts'

function panel(x: number, z0: number, z1: number, bottom = 0, top = 3.5): SwitchWall {
  return {
    position: [x, bottom, z0, x, bottom, z1, x, top, z0, x, top, z1],
    index: [0, 1, 2, 1, 3, 2],
  }
}

const right = panel(2.25, -6.8, -2.35)
const spot = switchPlacement(right)
if (!spot) throw new Error('Expected a switch placement on the intact right wall')
assert.equal(spot.x, 2.25)
assert.ok(spot.y >= 1.36 && spot.y <= 1.46)
assert.equal(spot.top, HALL.height - 0.12)
assert.deepEqual(switchPlacement(buildAsylum().get('wall')), spot)

const lamp = LAMPS.find(l => l.faulty && l.side === 1)!
const rib = Math.min(...RIBS.filter(z => z > lamp.z))
assert.ok(spot.z > lamp.z + 0.25 && spot.z < rib - 0.25)
assert.equal(switchPlacement(right, [spot.z + 0.18]), undefined)

// Missing, opposite, truncated or split faces must leave no floating hardware.
assert.equal(switchPlacement(), undefined)
assert.equal(switchPlacement(panel(-2.25, -6.8, 0)), undefined)
assert.equal(switchPlacement(panel(2.25, -6.8, -3)), undefined)
assert.equal(switchPlacement(panel(2.25, -6.8, 0, 1.35)), undefined)
assert.equal(switchPlacement(panel(2.25, -6.8, 0, 0, 3.2)), undefined)
const lo = panel(2.25, -6.8, spot.z - 0.01), hi = panel(2.25, spot.z + 0.01, 0)
assert.equal(switchPlacement({
  position: [...Array.from(lo.position), ...Array.from(hi.position)],
  index: [...Array.from(lo.index), ...Array.from(hi.index, i => i + 4)],
}), undefined)
assert.deepEqual(switchPlacement(right), spot)

// Check the rotated batch, including the clip ears and the projecting rocker.
const { position, normal, color, index } = buildSwitch(spot)
assert.equal(position.length, normal.length)
assert.equal(position.length, color.length)
assert.ok(color.every(c => c >= 0 && c <= 1))
assert.ok(index.length % 3 === 0 && index.length / 3 < 1500)
assert.ok(index.every(i => Number.isInteger(i) && i >= 0 && i * 3 < position.length))
let low = Infinity, high = -Infinity, plateTop = -Infinity, radius = 0
for (let i = 0; i < position.length; i += 3) {
  const x = spot.x - position[i + 2] / 1000
  const y = spot.y + position[i + 1] / 1000
  const z = spot.z + position[i] / 1000
  assert.ok(x <= HALL.wall && x > HALL.wall - 0.075)
  assert.ok(z > -3.63 && z > lamp.z + 0.13 && z < rib - 0.15)
  assert.ok(Math.abs(Math.hypot(normal[i], normal[i + 1], normal[i + 2]) - 1) < 1e-6)
  low = Math.min(low, y)
  high = Math.max(high, y)
  if (color[i] > 0.3) plateTop = Math.max(plateTop, y)
  if (y >= spot.top) radius = Math.max(radius, Math.abs(z - spot.z))
}
assert.ok(low > HALL.dado + 0.16 && low < HALL.dado + 0.24)
assert.ok(plateTop - low > 0.13 && plateTop - low < 0.17)
assert.ok(high >= spot.top && high <= spot.top + 0.01)
assert.ok(radius > 0.008 && radius < 0.012)
