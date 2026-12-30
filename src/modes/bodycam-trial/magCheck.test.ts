import assert from 'node:assert/strict'
import { MAG_CHECK, MagCheck, STACK, magCheckFrame, roundDepths } from './magCheck.ts'
import { SUPPORT, WeaponAnimator, startReload, tickWeapon, type WeaponInput, type WeaponState } from './weaponAnim.ts'

const M = MAG_CHECK

// The hand is on the base plate before anything moves, and the magazine is
// clear of the grip before it turns.
{
  assert.deepEqual(magCheckFrame(0), { stance: 0, hold: 0, pull: 0, show: 0 })
  assert.deepEqual(magCheckFrame(1), { stance: 1, hold: 1, pull: M.travel, show: 1 })
  let last = magCheckFrame(0)
  for (let u = 0; u <= 1; u += 0.005) {
    const f = magCheckFrame(u)
    if (f.pull > 0) assert.equal(f.hold, 1, 'nothing slides out on its own')
    if (f.show > 0.02) assert.ok(f.pull > 0.95 * M.travel, 'no turning inside the well')
    for (const k of ['stance', 'hold', 'pull', 'show'] as const) assert.ok(f[k] >= last[k] - 1e-9 && f[k] - last[k] < 0.05)
    last = f
  }
}

// Same time at any frame rate, one sound each way, and it stays up while held.
for (const fps of [30, 60, 144]) {
  const c = new MagCheck(), dt = 1 / fps
  const beats: string[] = []
  const run = (seconds: number, held: boolean) => {
    for (let i = 0; i < Math.round(seconds * fps); i++) {
      const beat = c.step(dt, held, false, false)
      if (beat) beats.push(beat)
    }
  }
  run(M.out + 0.05, true)
  assert.equal(c.u, 1)
  run(2, true)
  assert.equal(c.u, 1)
  run(M.back + 0.05, false)
  assert.equal(c.u, 0)
  assert.deepEqual(beats, ['check-out', 'check-in'])
  // A brush of the key never gets the magazine off its catch.
  run(0.1, true)
  run(0.4, false)
  assert.equal(c.u, 0)
  assert.equal(beats.length, 2)
}

// A shot puts it away at once, and it stays away until asked for again.
for (const [fired, busy] of [[true, false], [false, true]]) {
  const c = new MagCheck()
  for (let i = 0; i < 60; i++) c.step(1 / 60, true, false, false)
  c.step(1 / 60, true, fired, busy)
  for (let i = 0; i < Math.ceil(M.hurry * 60); i++) c.step(1 / 60, true, false, false)
  assert.equal(c.u, 0)
  for (let i = 0; i < 60; i++) c.step(1 / 60, true, false, false)
  assert.equal(c.u, 0)
  c.step(1 / 60, false, false, false)
  c.step(1 / 60, true, false, false)
  assert.ok(c.u > 0)
}

// One round per shot left, touching but never overlapping, all inside the body.
for (let n = 0; n <= 12; n++) {
  const depths = roundDepths(n)
  assert.equal(depths.length, n)
  depths.forEach((y, i) => {
    assert.ok(y - STACK.radius > 0 && y + STACK.radius < 0.112)
    if (i) assert.ok(y - depths[i - 1] >= 2 * STACK.radius)
  })
}

// Through the animator: it reads the host's state and changes none of it.
{
  const weapon: WeaponState = { ammo: 7, capacity: 12, shots: 0, cooldown: 0, reloadTime: 1.25, reloadRemaining: 0 }
  const input: WeaponInput = { speed: 0, stride: 0, yaw: 0, pitch: 0, extend: false, weapon, fov: 95, aspect: 16 / 9 }
  const a = new WeaponAnimator(5), idle = new WeaponAnimator(5), dt = 1 / 60
  const step = () => { tickWeapon(weapon, dt); return a.update(dt, input) }
  for (let i = 0; i < 30; i++) assert.equal(step().look, null)
  weapon.checking = true
  for (let i = 0; i < 60; i++) step()
  assert.deepEqual(a.frame.look, magCheckFrame(1))
  assert.equal(weapon.ammo, 7)

  // The arms go straight back out for a shot.
  weapon.shots++
  weapon.ammo--
  step()
  assert.equal(a.frame.flash, 1)
  for (let i = 0; i < 12; i++) step()
  assert.equal(a.frame.look, null)

  // The old magazine is home again before a reload lets it go.
  weapon.checking = false
  step()
  weapon.checking = true
  for (let i = 0; i < 60; i++) step()
  assert.ok(startReload(weapon))
  for (let i = 0; i < 120; i++) {
    const f = step()
    if (f.drop >= 0 || f.mag) assert.equal(f.look, null)
  }
  assert.equal(weapon.ammo, 12)

  // Nothing is left over once it is put away.
  weapon.checking = false
  for (let i = 0; i < 240; i++) step()
  Object.assign(weapon, { ammo: 7, shots: 0 })
  for (let i = 0; i < 30 + 60 + 13 + 1 + 60 + 120 + 240; i++) idle.update(dt, input)
  assert.deepEqual([...a.frame.left], [...SUPPORT])
  for (const k of ['x', 'y', 'z', 'pitch', 'yaw', 'roll'] as const) {
    assert.ok(Math.abs(a.frame.gun[k] - idle.frame.gun[k]) < 1e-3, `${k} returns to the ready hold`)
  }
}
