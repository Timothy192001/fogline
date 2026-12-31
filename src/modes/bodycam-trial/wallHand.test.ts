import assert from 'node:assert/strict'
import { DOORS, HALL as BUILDING, RIBS } from './asylum.ts'
import { WALL_HAND, chooseWall, dragHand, makeWallHand, wallClear, wallFace, type Wall } from './wallHand.ts'
import { SCRATCH, scratchSound } from './wallScratch.ts'
import { HALL, ZOMBIE, advance, makeZombie, place, sighting, strike, type Viewer } from './zombieBrain.ts'

// The hand follows the building: plaster, posts, casings, and nothing in the open doorway.
assert.deepEqual(wallFace(1, -1.5), { x: BUILDING.wall, finish: 'plaster' })
for (const z of RIBS) assert.ok(wallFace(-1, z)!.x < BUILDING.wall - 0.15)
for (const door of DOORS) {
  assert.equal(wallFace(door.side, door.at)?.finish, door.ajar ? undefined : 'wood')
  assert.equal(wallFace(door.side, door.at + door.width / 2 + 0.05)!.finish, 'wood')
}

// Some arrivals take a wall, never the one behind the statue.
{
  let at = 0
  const random = () => (at += 0.618034) % 1
  const near = Array.from({ length: 400 }, (_, i) => chooseWall(i % 2 ? 0.8 : -0.8, HALL.near, random))
  for (const side of [1, -1, 0]) assert.ok(near.filter(w => w === side).length > 60)
  for (let i = 0; i < 100; i++) assert.notEqual(chooseWall(0.8, HALL.far, random), 1)
  assert.ok(!wallClear(1, -4.5) && wallClear(-1, -4.5) && wallClear(1, 0))
}

const player: Viewer = { x: 0, z: 0, fx: 0, fz: 1 }
const approaches = (['far', 'near'] as const).flatMap(end =>
  ([-1, 1] as const).filter(side => wallClear(side, HALL[end])).map(side => ({ side, z: HALL[end] })))
assert.equal(approaches.length, 3)

for (const dt of [1 / 144, 1 / 30, 0.075]) {
  let beside = 0, touching = 0, bursts = 0, walked = 0
  for (const { side, z } of approaches) {
    for (let seed = 1; seed <= 25; seed++) {
      const o = makeZombie(seed), hand = makeWallHand()
      place(o, side * WALL_HAND.start, z, z < 0 ? 0 : Math.PI, 'shamble')
      o.wall = side as Wall
      let last = 0
      for (let t = 0; t < 40 && o.mode !== 'claw'; t += dt) {
        const was = { x: o.x, z: o.z }
        advance(o, player, [], dt)
        assert.ok(Math.abs(o.x) <= HALL.x && sighting(o, player).distance > 0.55)
        if (o.mode === 'sprint') assert.equal(o.wall, 0, 'a charge leaves the wall')
        if (o.wall) assert.equal(o.wall, side)
        // Its shoulder, square to the way it walks, a little under a rig's 0.2 m.
        const shoulder = { x: o.x + side * 0.24 * Math.abs(Math.cos(o.heading)), z: o.z }
        const due = dragHand(hand, o, shoulder, 0, dt)
        assert.ok(hand.weight >= 0 && hand.weight <= 1 && Math.abs(hand.weight - last) < 0.55)
        last = hand.weight
        if (due) {
          bursts++
          assert.ok(wallFace(side, hand.z), 'nothing to scratch in a doorway')
        }
        if (o.wall && o.mode === 'shamble') {
          beside += dt
          if (hand.weight > 0.8) {
            touching += dt
            walked += Math.hypot(o.x - was.x, o.z - was.z)
          }
        }
      }
      assert.equal(o.mode, 'claw', `seed ${seed} still arrives at ${dt}`)
    }
  }
  assert.ok(touching > 0.35 * beside, `${touching.toFixed(1)} of ${beside.toFixed(1)} s on the wall at ${dt}`)
  const spacing = walked / bursts
  assert.ok(spacing > 0.08 && spacing < 0.35, `a burst every ${spacing.toFixed(2)} m at ${dt}`)
}

// It keeps its eyes on the player from the wall, and a hit knocks it off.
{
  const o = makeZombie(4), hand = makeWallHand()
  place(o, -1.5, -5.8, 0, 'shamble')
  Object.assign(o, { wall: -1, timer: 99 })
  for (let i = 0; i < 60; i++) {
    advance(o, player, [], 1 / 60)
    dragHand(hand, o, { x: o.x - 0.24, z: o.z }, 0, 1 / 60)
  }
  assert.ok(o.x < -1.4 && hand.weight > 0.9)
  assert.ok(Math.abs(o.heading + o.turnLead - Math.atan2(-o.x, -o.z)) < 0.12)
  strike(o, 'torso', 0, -1)
  for (let i = 0; i < 24; i++) {
    advance(o, player, [], 1 / 60)
    assert.equal(dragHand(hand, o, { x: o.x - 0.24, z: o.z }, 0, 1 / 60), false)
  }
  assert.equal(o.wall, 0)
  assert.ok(hand.weight < 0.05)
}
// Anything not on a wall behaves as it always has.
assert.equal(makeZombie(1).wall, 0)
assert.ok(WALL_HAND.leave < ZOMBIE.charge)

// Two materials, no clicks at either end, never louder than its level.
const crossings = (d: Float32Array) => d.reduce((n, v, i) => n + (i && Math.sign(v) !== Math.sign(d[i - 1]) ? 1 : 0), 0) / d.length
for (const rate of [44100, 48000]) {
  for (const finish of Object.keys(SCRATCH) as (keyof typeof SCRATCH)[]) {
    const d = scratchSound(rate, 31, finish)
    assert.deepEqual(scratchSound(rate, 31, finish), d)
    assert.ok(d.every(v => Math.abs(v) <= 0.5 + 1e-6))
    assert.ok(Math.abs(d[0]) < 0.01 && Math.abs(d[d.length - 1]) < 0.01)
    assert.ok(d.some(v => Math.abs(v) > 0.45))
  }
  assert.ok(crossings(scratchSound(rate, 31, 'plaster')) > 1.3 * crossings(scratchSound(rate, 31, 'wood')))
}
