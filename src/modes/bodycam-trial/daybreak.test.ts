import assert from 'node:assert/strict'
import {
  Daybreak, GROUND_Y, TRENCH_HALF_LEN, TRENCH_HALF_W, TRENCH_Z,
  clear, constrain, groundY, inTrench, reinforce,
} from './daybreak.ts'
import { Partner } from './partner.ts'
import { advance, makeZombie, place, sighting } from './zombieBrain.ts'

const field = new Daybreak()
const origin = { x: 0, z: 0, fx: 0, fz: -1 }

// Trench floor is y = 0; open no man's land between trenches is GROUND_Y.
for (const tz of TRENCH_Z) {
  assert.equal(groundY(0, tz), 0)
  assert.equal(inTrench(tz, TRENCH_Z.indexOf(tz)), true)
}
assert.equal(groundY(0, -13), GROUND_Y)
assert.equal(groundY(0, -40), GROUND_Y)

// Sightlines across open no man's land are clear for parapet firing.
assert.equal(clear({ x: 0, z: 0 }, { x: 8, z: -20 }), true)
assert.equal(clear({ x: -12, z: -26 }, { x: 10, z: -50 }), true)

// Player is locked inside Trench 1 while defending.
const locked = field.constrainPlayer({ x: 0, z: -10 }, 0.54)
assert.ok(locked.z >= TRENCH_Z[0] - TRENCH_HALF_W + 0.54 - 1e-6)
assert.ok(locked.z <= TRENCH_Z[0] + TRENCH_HALF_W - 0.54 + 1e-6)

// Once advancing, player can move freely across no man's land toward Trench 2.
field.waves.phase = 'advancing'
const crossing = field.constrainPlayer({ x: 2, z: -14 }, 0.54)
assert.equal(crossing.z, -14)
field.waves.phase = 'defending'

// Zombies can spawn and advance across no man's land into the player's trench.
assert.ok(reinforce(origin, [], () => 0.4))
assert.deepEqual(constrain({ x: 25, z: -130 }), { x: TRENCH_HALF_LEN - 0.48, z: -116 + 0.48 })

const refuge = field.rescue(origin, [origin])
assert.equal(refuge.z, TRENCH_Z[0])
assert.ok(Math.abs(refuge.x) >= 4)

// Partner follows player along the trench and zombies reach the player across no man's land.
field.update(origin)
const p = { position: { x: -8, z: 0 }, velocity: { x: 0, z: 0 }, yaw: 0 }
const partner = new Partner(p, field)
p.position = { x: 0, z: 0 }
for (let i = 0; i < 600; i++) partner.update(0.04, p, [], i * 0.04, false)
assert.ok(sighting(partner, origin).distance < 5)

const o = makeZombie(1)
place(o, 2, -20, 0, 'shamble')
let landed = false
for (let tick = 0; tick < 2000 && !landed; tick++) {
  landed = advance(o, origin, [], 0.05, field)
}
assert.ok(landed, "zombie should cross no man's land and reach the trench")
console.log('daybreak parallel trench tests passed')
