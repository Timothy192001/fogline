import assert from 'node:assert/strict'
import { Daybreak, TRENCH_HALF_W, TRENCH_Z } from './daybreak.ts'
import { SQUAD_SLOTS, createSquad, stepSquad } from './squad.ts'

const field = new Daybreak()
const player = { x: 0, z: TRENCH_Z[0] }
field.update(player)

const men = createSquad(SQUAD_SLOTS.length, player, field)
assert.equal(men.length, 7)
for (const m of men) {
  assert.ok(Math.abs(m.z - TRENCH_Z[0]) <= TRENCH_HALF_W - 0.45, 'squad starts inside narrow Trench 1')
}

// During defense, squad holds the Trench 1 parapet and fires at oncoming zombies across no man's land.
const threats = [{ x: 1, z: -22, alive: true }]
let fired = 0
for (let i = 0; i < 120; i++) {
  fired += stepSquad(men, player, threats, field, 0.05, () => 0.2).length
}
assert.ok(fired > 0, "squad should engage zombies crossing no man's land")
for (const m of men) {
  assert.ok(Math.abs(m.z - TRENCH_Z[0]) <= TRENCH_HALF_W - 0.45, 'squad holds the trench line while defending')
  assert.ok(Math.hypot(m.x - player.x, m.z - player.z) >= 0.9, 'squad does not crowd player')
}

// When advancing, squad climbs out and moves forward with the player toward Trench 2.
field.waves.phase = 'advancing'
const crossingPlayer = { x: 0, z: -16 }
field.update(crossingPlayer)
for (let i = 0; i < 240; i++) stepSquad(men, crossingPlayer, [], field, 0.05, () => 0.5)
for (const m of men) {
  assert.ok(m.z < TRENCH_Z[0] - TRENCH_HALF_W - 2, "squad climbs out and crosses no man's land")
}
console.log('bodycam trench zombies squad tests passed')
