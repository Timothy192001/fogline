import assert from 'node:assert/strict'
import { FOOTPRINT } from './asylum.ts'
import { blockBodies } from './bodyBlock.ts'
import { advance, makeZombie, place, ZOMBIE } from './zombieBrain.ts'

const body = (x: number, z: number) => ({ alive: true, root: { visible: true, position: { x, z } } })
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, `${a} vs ${b}`)
const origin = { x: 0, z: 0 }
const gap = ZOMBIE.hold

for (const dt of [1 / 144, 1 / 30, 0.075]) {
  // Sprint straight at the opening zombie. Even at the end of the hall
  // it should be able to claw without being pushed through the doors.
  const player = { x: 0.55, z: -4, fx: 0, fz: -1 }
  const zombie = makeZombie(101)
  place(zombie, player.x, -6.3, 2.75, 'lurk')
  const target = { alive: true, root: { visible: true, position: zombie } }
  let hits = 0
  for (let t = 0; t < 1.4; t += dt) {
    const v = { x: 0, z: -3.6 }
    blockBodies(player, v, [target], dt)
    player.x += v.x * dt
    player.z += v.z * dt
    assert.ok(Math.hypot(player.x - zombie.x, player.z - zombie.z) >= gap - 1e-8)
    if (advance(zombie, player, [], dt)) hits++
  }
  assert.ok(hits > 0)
  assert.ok(Math.abs(player.x - 0.55) < 0.01, 'stay centred at contact')
  assert.ok(Math.abs(player.z - (-6.3 + gap)) < 0.01, 'stop at arm’s length')
  const back = { x: 0, z: 3.6 }
  blockBodies(player, back, [target], dt)
  assert.equal(back.z, 3.6)

  // Use the remaining distance this frame. No phantom step next frame.
  const forward = { x: 0, z: -3.6 }
  blockBodies(origin, forward, [body(0, -gap - dt)], dt)
  close(forward.z, -1)
  const ahead = body(0, -gap)
  blockBodies(origin, forward, [ahead], dt)
  close(forward.z, 0)
  const diagonal = { x: 2, z: -2 }
  blockBodies(origin, diagonal, [ahead], dt)
  close(diagonal.x, 2)
  close(diagonal.z, 0)

  // A wall or another attacker can take away the free slide.
  const wall = { x: FOOTPRINT.x, z: 0 }
  const slant = body(wall.x - gap * 0.6, -gap * 0.8)
  const push = { x: 0, z: -3.6 }
  blockBodies(wall, push, [slant], dt)
  close(push.x, 0)
  close(push.z, 0)
  const left = body(-gap * 0.6, -gap * 0.8), right = body(gap * 0.6, -gap * 0.8)
  for (const pair of [[left, right], [right, left]]) {
    const into = { x: 0.5, z: -3 }
    blockBodies(origin, into, pair, dt)
    close(into.x, 0)
    close(into.z, 0)
  }

  const hidden = body(0, -gap)
  hidden.root.visible = false
  ahead.alive = false
  const free = { x: 0, z: -3.6 }
  blockBodies(origin, free, [ahead, hidden, body(0, -2)], dt)
  assert.equal(free.z, -3.6)
}
console.log('bodycam zombie contact tests passed')
