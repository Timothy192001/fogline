import assert from 'node:assert/strict'
import { Daybreak, clear, constrain } from './daybreak.ts'
import { SQUAD_SLOTS, createSquad, stepSquad } from './squad.ts'

const field = new Daybreak()
const player = { x: 0, z: 0 }
field.update(player)

const men = createSquad(SQUAD_SLOTS.length, player, field)
assert.equal(men.length, 7)
for (const m of men) {
  assert.deepEqual(constrain({ x: m.x, z: m.z }, 0.48), { x: m.x, z: m.z })
}

// Advance the player down the centre trench; the squad follows and keeps spacing.
const movedPlayer = { x: 0, z: -26 }
field.update(movedPlayer)
for (let i = 0; i < 400; i++) stepSquad(men, movedPlayer, [], field, 0.05, () => 0.5)
for (const m of men.slice(0, 5)) {
  assert.ok(Math.hypot(m.x - movedPlayer.x, m.z - movedPlayer.z) < 12, 'centre squad should advance with player')
  assert.ok(Math.hypot(m.x - movedPlayer.x, m.z - movedPlayer.z) >= 1.0, 'soldiers must not crowd the player')
  assert.ok(clear(m, m, 0.46), 'soldiers must stay clear of trench banks')
}

// Place a visible zombie downrange; riflemen aim and fire.
const threats = [{ x: 0, z: -36, alive: true }]
let fired = 0
for (let i = 0; i < 120; i++) {
  fired += stepSquad(men, movedPlayer, threats, field, 0.05, () => 0.2).length
}
assert.ok(fired > 0, 'riflemen should engage visible zombies in the trench')
console.log('bodycam trench zombies squad tests passed')
