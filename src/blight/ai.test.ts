// Realism Stage 6: the dead drift, notice (with a beat), then chase round walls; thinking is rationed.
import assert from 'node:assert/strict'
import { DeadAI, AI, type Walker } from './ai.ts'
import { slide, type Walkable } from '../engine/collide.ts'

// a wall at z = 0 with a gate at x = 0 (3 m wide); a house inside
const walk: Walkable = {
  ground: () => 0,
  boxes: [
    { minX: -50, maxX: -1.5, minZ: -0.5, maxZ: 0.5, top: 4 },
    { minX: 1.5, maxX: 50, minZ: -0.5, maxZ: 0.5, top: 4 },
    { minX: -4, maxX: 4, minZ: 6, maxZ: 10, top: 5 },
  ],
  ladders: [],
  minX: -60, maxX: 60, minZ: -80, maxZ: 60,
}
const ai = new DeadAI(walk, { x: 0, z: 0, half: 1.5 })
const mk = (x: number, z: number): Walker => ({ pos: { x, z }, steerX: 0, steerZ: 0, heading: 0, alive: true, hp: 100 })

// far from the player: drifting, slowly
const far = mk(20, -60)
const px = 0, pz = 14 // the player behind the house
ai.update([far], px, pz, 0.016, 1.1)
for (let i = 0; i < 40; i++) ai.update([far], px, pz, 0.016, 1.1)
assert.equal(ai.stateOf(far), 'drift')
assert.ok(Math.hypot(far.steerX, far.steerZ) <= AI.drift + 1e-6, 'drifts slowly')

// hurt: notices at once, stands still for the beat, then chases
far.hp = 60
ai.update([far], px, pz, 0.016, 1.1)
assert.equal(ai.stateOf(far), 'notice')
assert.equal(far.steerX, 0); assert.equal(far.steerZ, 0)
for (let i = 0; i < 70; i++) ai.update([far], px, pz, 0.016, 1.1)
assert.equal(ai.stateOf(far), 'chase')

// a chaser walks from outside the wall, through the gate, round the house, to the player, never inside a box
const c = mk(-12, -8)
const inBox = (x: number, z: number) => walk.boxes.some((b) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ)
let gate = false, t = 0
for (; t < 60; t += 0.05) {
  ai.update([c], px, pz, 0.05, 1.1)
  const [x, z] = slide(walk, c.pos.x, c.pos.z, c.steerX * 1.2 * 0.05, c.steerZ * 1.2 * 0.05, 0, 0.3)
  c.pos.x = x; c.pos.z = z
  assert.ok(!inBox(x, z), `inside a box at ${x.toFixed(2)}, ${z.toFixed(2)}`)
  if (Math.abs(z) < 0.6 && Math.abs(x) < 1.6) gate = true
  if (Math.hypot(px - x, pz - z) < 1.2) break
}
assert.ok(gate, 'came in by the gate')
assert.ok(Math.hypot(px - c.pos.x, pz - c.pos.z) < 1.2, `reached the player (at ${c.pos.x.toFixed(1)}, ${c.pos.z.toFixed(1)} after ${t.toFixed(1)} s)`)

// thinking is rationed: 100 far-off bodies over one second think about rateFar's worth, not every frame
const crowd = Array.from({ length: 100 }, (_, i) => mk(-40 + (i % 10) * 8, -70 + Math.floor(i / 10) * 1.5))
const before = ai.thoughts
for (let i = 0; i < 60; i++) ai.update(crowd, px, pz, 1 / 60, 1.1)
const per = (ai.thoughts - before) / 100
assert.ok(per <= 1 / AI.rateNear + 1, `near ones think about 10 times a second (${per.toFixed(1)})`)
assert.ok(per < 60, 'nobody thinks every frame')
console.log('dead ai ok', `(reached the player in ${t.toFixed(1)} s, ${per.toFixed(1)} thoughts a body a second)`)
