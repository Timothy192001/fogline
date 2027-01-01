import assert from 'node:assert/strict'
import { FOOTPRINT } from './asylum.ts'
import { HALL, ZOMBIE, advance, makeZombie, place, sighting } from './zombieBrain.ts'

// Walk or sprint into a grappler against each wall, then hold still. Its feet
// must slide out of the way without going through the wearer or the plaster.
function press(x: number, z: number, fx: number, fz: number, speed: number, dt: number) {
  const o = makeZombie(10)
  place(o, x, z, Math.atan2(-fx, -fz), 'shamble')
  o.mode = 'claw'
  const v = { x: x - 0.87 * fx, z: z - 0.87 * fz, fx, fz }
  let hits = 0, closest = Infinity
  for (let i = 0; i < 2 / dt; i++) {
    v.x = Math.max(-FOOTPRINT.x, Math.min(FOOTPRINT.x, v.x + speed * dt * fx))
    v.z = Math.max(FOOTPRINT.far, Math.min(FOOTPRINT.near, v.z + speed * dt * fz))
    const before = { x: o.x, z: o.z }
    if (advance(o, v, [], dt)) hits++
    closest = Math.min(closest, sighting(o, v).distance)
    assert.ok(Math.abs(o.x) <= HALL.x && o.z >= HALL.far && o.z <= HALL.near)
    assert.ok(Math.hypot(o.x - before.x, o.z - before.z) <= (2 * ZOMBIE.sprint + ZOMBIE.walk) * dt)
  }
  assert.ok(hits > 0)
  assert.ok(sighting(o, v).distance >= ZOMBIE.hold - 1e-8)
  return closest
}

for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.075]) {
  for (const speed of [1.85, 3.6]) {
    for (const side of [-1, 1]) {
      assert.ok(press(side * HALL.x, 0, side, 0, speed, dt) > 0.6)
      const end = side > 0 ? HALL.near : HALL.far
      assert.ok(press(0, end, 0, side, speed, dt) > 0.6)
      for (const sign of [-1, 1]) {
        const diagonal = Math.SQRT1_2
        assert.ok(press(sign * HALL.x, end, sign * diagonal, side * diagonal, speed, dt) > 0.35)
      }
    }
  }
}
