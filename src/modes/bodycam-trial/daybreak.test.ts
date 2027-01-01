import assert from 'node:assert/strict'
import { Daybreak, ENTRY, LANES, ROWS, clear, constrain, reinforce } from './daybreak.ts'
import { Partner } from './partner.ts'
import { advance, makeZombie, place, sighting } from './zombieBrain.ts'

const field = new Daybreak()
const origin = { x: 0, z: 0, fx: 0, fz: -1 }
for (const [x, z] of ENTRY) assert.deepEqual(constrain({ x, z }), { x, z })
for (const x of LANES) assert.ok(clear({ x, z: 0 }, { x, z: -104 }, 0.54))
for (const z of ROWS) assert.ok(clear({ x: -22, z }, { x: 22, z }, 0.54))
assert.equal(clear(origin, { x: 22, z: -24 }), false)
assert.equal(clear({ x: -22, z: -9 }, { x: 0, z: -9 }), false)
assert.equal(constrain({ x: -2.8, z: -37 }).x, -2.8 + 0.48)
assert.deepEqual(constrain({ x: 27, z: -109 }), { x: 24.52, z: -107.52 })
assert.ok(reinforce(origin, [], () => 0))
assert.equal(reinforce(origin, LANES.flatMap(x => ROWS.map(z => ({ x, z }))), () => 0), null)
const refuge = field.rescue(origin, [origin])
assert.ok(Math.hypot(refuge.x, refuge.z) > 10)

// Follow through multiple crossings using the same movement as the rig.
for (const [x, z, sx, sz] of [[22, -40, 0, -14], [-23, -93, 22, -7], [1, -11, -22, -104], [-11, -52, 22, -10]]) {
  const v = { ...origin, x, z }
  field.update(v)
  const p = { position: { x: sx, z: sz }, velocity: { x: 0, z: 0 }, yaw: 0 }
  const partner = new Partner(p, field)
  p.position = v
  for (let i = 0; i < 1500; i++) partner.update(0.04, p, [], i * 0.04, false)
  assert.ok(clear(partner, v))
  assert.ok(sighting(partner, v).distance < (partner.patrol.mode === 'wait' ? 5 : 3))
  for (let seed = 1; seed <= 3; seed++) {
    const o = makeZombie(seed)
    place(o, sx, sz, 0, 'shamble')
    let landed = false
    for (let tick = 0; tick < 8000 && !landed; tick++) {
      landed = advance(o, v, [], 0.05, field)
      assert.ok(clear(o, o, 0.47))
    }
    assert.ok(landed, JSON.stringify([seed, o.x, o.z, v]))
  }
}
