import assert from 'node:assert/strict'
import { GRIP, RELOAD, TACTICAL, magDrop, reloadFrame, WEAPON } from '../../weaponAnim.ts'
import { fall, flatness, release, DROP } from '../../magazineDrop.ts'
import { CLEAR_TIME, dropOrigin, Exchange, Handling, wallWeight, wellTravel } from './motion.ts'

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`)
for (const empty of [true, false]) {
  const b = empty ? RELOAD : TACTICAL
  for (const reloadTime of [0.8, 1.25, 1.9]) {
    const w = { ammo: empty ? 0 : 4, reloadTime, reloadRemaining: reloadTime }
    const x = new Exchange()
    let count = 0
    for (let step = 0; step <= 200; step++) {
      const u = step / 200
      w.reloadRemaining = (1 - u) * reloadTime
      const base = reloadFrame(u, empty, reloadTime)
      if (x.sample(w)) {
        count++
        near(x.thumb, 1)
        assert.ok(x.dropAge >= 0 && x.dropAge < 0.006 * reloadTime)
        x.begin(w)
      }
      assert.equal(x.sample(w), false)
      near(x.lift, base.stance)
      if (x.carry) assert.ok(base.mag)
      if (u === b.align) near(x.guide, 1)
      if (u === b.seat) {
        near(x.pressure, 1)
        near(x.carry, 1)
        near(base.mag!.y, 0)
      }
      if (u === RELOAD.grab || u === RELOAD.rack) {
        near(x.rack, empty ? 1 : 0)
        if (empty) assert.ok(base.slide >= WEAPON.slideLock)
      }
      if (!empty) near(x.rack, 0)
      if (u >= b.regrip) {
        near(base.slide, 0)
        near(x.pressure + x.rack + x.carry + x.thumb, 0)
      }
    }
    assert.equal(count, 1)
    near(x.index + x.lift, 0)
    // Catch and exchange can both be skipped on a slow frame. Use the
    // original load and clock, even if ammo has already been replenished.
    x.begin(w)
    w.ammo = 12
    assert.ok(x.sample(w))
    assert.equal(x.empty, empty)
    near(x.dropAge, (1 - b.release) * reloadTime)
    assert.equal(x.sample(w), false)
  }
}

// Stay aligned through the full grip depth, including the projecting
// cartridge. Late frames hand off at the same point, with time left over
// for the world-space simulation.
near(wellTravel(0), 0)
near(wellTravel(0.08), magDrop(0.08).along)
const clear = wellTravel(CLEAR_TIME)
assert.ok(clear >= GRIP.length + 0.008)
assert.ok(clear > GRIP.length + 0.004 + 0.0046, 'clear the full radius of the top round')
near(wellTravel(1), clear)
const origin = { x: 0, z: 0 }
for (const [x, z] of [[0, -14], [5, -4], [-3, 6], [1, -2]]) {
  dropOrigin(x, z, origin)
  const body = release([x - origin.x, 1.4, z - origin.z], [0, 0, 0, 1],
    { x: 0, z: 0 }, { x: 0, z: -1 }, 0, () => 0.5)
  fall(body, 1 / 30)
  assert.ok(Math.hypot(body.at[0] + origin.x - x, body.at[2] + origin.z - z) < 0.06)
  fall(body, 3)
  assert.ok(body.resting)
}
assert.deepEqual(origin, { x: 0, z: 0 })
for (const fps of [15, 30, 60, 144]) {
  const floor = 0.31
  const spent = release([0, 1.35 - clear, 0], [0, 0, 0, 1],
    { x: 0.2, z: 0 }, { x: 0, z: -1 }, floor, () => 0.5)
  const frame = Math.ceil(fps * CLEAR_TIME)
  fall(spent, frame / fps - CLEAR_TIME)
  for (let i = frame; i < 3 * fps; i++) fall(spent, 1 / fps)
  assert.ok(spent.resting && spent.landed !== null)
  assert.ok(flatness(spent.turn) > 0.999)
  assert.ok(Math.abs(spent.at[1] - floor - DROP.half[0]) < 0.001)
  const at = [...spent.at]
  fall(spent, 1)
  assert.deepEqual(spent.at, at)
}

near(wallWeight(Infinity), 0)
near(wallWeight(0.46), 1)
near(wallWeight(0.71), 0.5)
const light = new Handling({ mass: 0.5 })
const heavy = new Handling({ mass: 1.4 })
const quiet = new Handling({ mass: 1.4, reducedMotion: true })
for (const h of [light, heavy, quiet]) {
  for (let i = 0; i < 60; i++) h.update(1 / 60, 3.6, 0, 0, Infinity)
  near(h.cant + h.z, 0)
}
assert.ok(heavy.pitch < light.pitch && heavy.y < light.y && quiet.y > heavy.y)
for (const fps of [30, 60, 144]) {
  const h = new Handling()
  for (let i = 0; i < fps; i++) h.update(1 / fps, 0, Math.PI, 0, 0.4)
  near(h.z, 0.035)
  h.update(1 / fps, 0, -Math.PI, 1, 0.4)
  near(h.z + h.cant + h.y, 0)
  for (let i = 0; i < 2 * fps; i++) h.update(1 / fps, 0, -Math.PI, 0, Infinity)
  near(h.z, 0)
  near(h.cant, 0)
  h.update(1 / fps, 0, -Math.PI + 0.12, 0, Infinity)
  assert.ok(h.cant < 0 && h.cant > -0.1)
  h.update(1 / fps, 0, 0, 0, Infinity, true)
  near(h.cant, 0)
}
console.log('Bodycam pistol handling and reload contacts passed')
