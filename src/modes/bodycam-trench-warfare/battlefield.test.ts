import assert from 'node:assert/strict'
import { CRATERS, EXITS, FIELD, FRONT, LIP, PORTS, SHELTERS, TREES, WIRES, terrain, wireGap } from './battlefield.ts'
import { TRENCH, clearance, fits, floorAt, inTrench, move, standingHeight } from './layout.ts'

function walk(x: number, z: number, tx: number, tz: number) {
  const steps = Math.ceil(Math.hypot(tx - x, tz - z) * 24)
  for (let i = steps; i > 0; i--) {
    const p = move(x, z, x + (tx - x) / i, z + (tz - z) / i)
    assert.ok(fits(p.x, p.z), 'walkable throughout')
    x = p.x
    z = p.z
  }
  assert.ok(Math.hypot(x - tx, z - tz) < 1e-6, `blocked at ${x},${z} on the way to ${tx},${tz}`)
}

assert.ok(FIELD.z1 - FIELD.z0 > 100)
for (const origin of [0, FRONT]) {
  const sign = origin === 0 ? 1 : -1
  const lane = origin + sign * 0.21
  const back = origin + sign * 1.9
  for (const [i, z] of PORTS.entries()) {
    const platform = origin - sign * 0.66
    walk(lane, z, platform, z)
    assert.ok(standingHeight(platform, z) + TRENCH.chest > TRENCH.ground + 0.4)
    assert.equal(floorAt(lane, z), 0)
    walk(lane, z + 3, lane, z - 7.1)
    if (i < PORTS.length - 1) {
      assert.ok(!inTrench(lane, z - 10))
      walk(lane, z - 7.1, back, z - 7.1)
      walk(back, z - 7.1, back, z - 12.9)
      walk(back, z - 12.9, lane, z - 12.9)
    }
  }
  for (const z of SHELTERS) {
    walk(lane, z, origin + sign * 4.38, z)
    assert.ok(clearance(lane, z, sign, 0, 5) > 4)
    assert.ok(!fits(origin + sign * 5, z))
  }
  for (const z of EXITS) {
    assert.equal(standingHeight(origin + sign * LIP, z), TRENCH.ground)
    assert.ok(Math.abs(standingHeight(origin + sign * (LIP - 0.95) / 2, z) - 1) < 1e-8)
  }
}

for (const z of EXITS) {
  walk(0.21, z, FRONT - 0.21, z)
  assert.ok(WIRES.every(row => wireGap(row, z)))
}
for (const row of WIRES) {
  for (let z = -101; z <= 0; z++) if (!wireGap(row, z)) assert.ok(!fits(row, z))
}
for (const t of TREES) {
  if (t.x < FIELD.x1 && t.x > FIELD.x0) assert.ok(!fits(t.x, t.z))
}
assert.ok(CRATERS.length > 20)
for (const h of CRATERS) {
  const centre = terrain(h.x, h.z)
  assert.ok(centre < terrain(h.x + h.r, h.z))
  assert.equal(floorAt(h.x, h.z), centre)
  assert.equal(standingHeight(h.x, h.z), centre)
}
console.log('bodycam trench battlefield routes and relief passed')
