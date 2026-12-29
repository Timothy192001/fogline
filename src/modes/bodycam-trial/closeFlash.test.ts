import assert from 'node:assert/strict'
import { CLOSE_FLASH as C, clearance, closeFlash, type Limb, type Vec } from './closeFlash.ts'

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`)

// The lens is at chest height looking down -Z, with the muzzle 0.58 m ahead.
const muzzle: Vec = [0.085, 1.22, -0.58], ahead: Vec = [0, 0, -1], decay = 1.5
/** Head and chest of a zombie leaning in, its chest `z` metres ahead. */
const zombie = (z: number): Limb[] => [
  { a: [0.02, 1.35, -z], b: [0.02, 1.52, 0.1 - z], radius: 0.13 },
  { a: [0.1, 0.85, -z - 0.05], b: [0.09, 1.2, -z], radius: 0.165 },
]
const shoot = (body: Limb[], at = muzzle, way = ahead, reach = 0.58) => {
  const { back, level } = closeFlash(at, way, reach, body, decay)
  const p: Vec = [at[0] - way[0] * back, at[1] - way[1] * back, at[2] - way[2] * back]
  return { back, level, gap: clearance(p, body) }
}

// Surface distance off the side, past the ends, inside, and of a lone point.
const post: Limb = { a: [0, 0, 0], b: [0, 1, 0], radius: 0.1 }
near(clearance([0.5, 0.5, 0], [post]), 0.4)
near(clearance([0, 1.5, 0], [post]), 0.4)
near(clearance([0, 0.5, 0], [post]), -0.1)
near(clearance([0, 0.5, 0], [{ ...post, b: post.a }]), 0.4)
assert.equal(clearance(muzzle, []), Infinity)

// An empty hall, or a zombie well down it, gets the whole flash at the muzzle.
assert.deepEqual(closeFlash(muzzle, ahead, 0.58, [], decay), { back: 0, level: 1 })
assert.deepEqual(closeFlash(muzzle, ahead, 0.58, zombie(2.5), decay), { back: 0, level: 1 })

// The bug: at clawing range the muzzle is inside the chest. The light has to
// come out in front of it, and the hall must still light up.
assert.ok(clearance(muzzle, zombie(0.73)) < 0.02)
const claw = shoot(zombie(0.73))
assert.ok(claw.gap > 0.3 && claw.back > 0.3, `${claw.gap} m clear`)
assert.ok(claw.level > 0.1 && claw.level < 0.4)

// Closing in: always outside, never past the wearer's chest, only ever dimmer,
// and a surface is never lit harder than from the full-light distance.
let last = 1
for (let z = 2.5; z >= 0.4; z -= 0.01) {
  const { back, level, gap } = shoot(zombie(z))
  assert.ok(gap > 0, `inside the body at ${z}`)
  assert.ok(back >= 0 && 0.58 - back >= C.chest - 1e-9)
  assert.ok(level <= last + 0.02, `brighter at ${z}`)
  if (gap > C.least) assert.ok(level * gap ** -decay <= C.full ** -decay + 1e-9)
  last = level
}

// Nothing depends on which way the hall runs.
const turn = ([x, y, z]: Vec): Vec => [-z, y, x]
const turned = zombie(0.73).map(({ a, b, radius }) => ({ a: turn(a), b: turn(b), radius }))
near(shoot(turned, turn(muzzle), turn(ahead)).back, claw.back)

// A wall has already pushed the light back to the lens: leave it there.
const pinned = shoot(zombie(0.5), [0.085, 1.22, -0.05], ahead, 0.05)
assert.equal(pinned.back, 0)
// Pressed right up against the lens there is no room, but still some light.
assert.ok(shoot(zombie(0.15)).level > 0.02)
