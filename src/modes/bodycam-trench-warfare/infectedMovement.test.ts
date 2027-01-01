import assert from 'node:assert/strict'
import { advance, makeZombie, place, strike, ZOMBIE, type Viewer } from '../bodycam-trial/zombieBrain.ts'
import { clearShot, moveInfected } from './infectedMovement.ts'
import { fits, START } from './layout.ts'
import { BAYS, EXITS, SHELTERS } from './line.ts'

const start = { ...START, fx: 0, fz: -1 }
assert.ok(clearShot(start, { x: 0.35, z: -7.5 }))
assert.ok(!clearShot(start, { x: 0.35, z: -12.5 }), 'earth between bays')
assert.ok(clearShot({ x: 1.8, z: -7.2 }, { x: 1.8, z: -12.5 }))
for (const z of SHELTERS) {
  const inside = { x: 4.4, z }
  assert.ok(clearShot({ x: 0.3, z }, inside))
  assert.ok(!clearShot(inside, { x: 0.3, z: z + 2 }))
}

// With space to manoeuvre, trench and trial use identical shamble and
// charge timing, recoil and attacks, even after translating 96 m down the line.
for (const dt of [1 / 144, 1 / 30, 0.075]) {
  const trial = makeZombie(8), trench = makeZombie(8)
  const viewer = { x: 0.34, z: 0, fx: 0, fz: -1 }
  const offset = BAYS[BAYS.length - 1]
  place(trial, viewer.x, -2.8, 0, 'shamble')
  place(trench, viewer.x, offset - 2.8, 0, 'shamble')
  for (let i = 0; i < 5 / dt; i++) {
    if (i === 5) {
      strike(trial, 'torso', 0, -1)
      strike(trench, 'torso', 0, -1)
    }
    const hit = advance(trial, viewer, [], dt)
    assert.equal(moveInfected(trench, { ...viewer, z: offset }, [], dt), hit)
    assert.equal(trench.mode, trial.mode)
    assert.ok(Math.abs(trench.z - trial.z - offset) < 1e-6)
    assert.ok(Math.abs(trench.x - trial.x) < 1e-6)
  }
}

// Turn both ways around earth traverses, including arrivals from the side.
function chase(x: number, z: number, viewer: Viewer, dt: number) {
  const o = makeZombie(5)
  place(o, x, z, 1.2, 'shamble')
  for (let t = 0; t < 160; t += dt) {
    const hit = moveInfected(o, viewer, [], dt)
    assert.ok(fits(o.x, o.z))
    if (hit) {
      assert.ok(clearShot(o, viewer))
      return
    }
  }
  throw new Error(`stuck at ${o.x}, ${o.z}`)
}
chase(0.3, -103, start, 0.075)
chase(START.x, START.z, { ...start, z: -103 }, 1 / 30)
chase(4, SHELTERS[0], { ...start, x: -2, z: EXITS[2] }, 1 / 60)
// Close to a tread, a swipe can reach over the corner even though the
// attacker's shoulders would be too wide to take the same path.
chase(0.43, -80.59, { ...start, x: -0.06, z: -81.12 }, 1 / 30)

// Sustained pressure into a dead end. The rear rank must not push the
// front through the revetment, one another or the wearer's chest.
const dugout = { ...start, x: 3.7, z: SHELTERS[0] }
const crowd = Array.from({ length: 8 }, (_, i) => {
  const o = makeZombie(11 + i)
  place(o, 0.33, -30 - i, 0, 'shamble')
  return o
})
let hits = 0
for (let frame = 0; frame < 240; frame++) {
  for (const o of crowd) {
    if (moveInfected(o, dugout, crowd, 0.075)) hits++
    assert.ok(fits(o.x, o.z))
    assert.ok(Math.hypot(o.x - dugout.x, o.z - dugout.z) > ZOMBIE.hold - 0.001)
    for (const p of crowd) if (o !== p) assert.ok(Math.hypot(o.x - p.x, o.z - p.z) > 0.44)
  }
}
assert.ok(hits >= 5)
