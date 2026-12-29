import assert from 'node:assert/strict'
import { advanceCase, BRASS, eject } from '../../discharge.ts'
import { pose, Recoil, rng, WEAPON } from '../../weaponAnim.ts'
import { CASES, FireEvents, FireMotion, profiles, PUFFS } from './motion.ts'

for (const fps of [15, 30, 60, 144, 240]) {
  const m = new FireMotion()
  let flashes = 0, peak = 0, rebound = 0
  for (let i = 0; i < fps; i++) {
    m.update(1 / fps, 'pistol', !i, false, false, false)
    if (!i) {
      assert.ok(m.slide > 0.9 && m.trigger === 1)
      assert.ok(m.offset.z > 0 && m.offset.pitch > 0)
      assert.equal(m.flash, 1)
    }
    if (m.flash) flashes++
    peak = Math.max(peak, m.offset.pitch)
    rebound = Math.min(rebound, m.offset.pitch)
    if (i / fps >= 0.11) assert.equal(m.slide + m.trigger + m.glow, 0)
  }
  assert.ok(flashes >= 1 && flashes <= 2)
  assert.ok(peak > 0.05 && peak < 0.18 && rebound < 0)
  assert.ok(Math.abs(m.offset.pitch) < 0.0001 && Math.abs(m.offset.z) < 0.0001)
}
{
  const m = new FireMotion(), reduced = new FireMotion()
  const step = () => m.update(0.016, 'pistol', false, true, false, true)
  m.update(0.016, 'pistol', true, true, false, true)
  reduced.update(0.016, 'pistol', true, true, true, false)
  const first = m.seed
  assert.ok(reduced.flash < m.flash)
  step()
  assert.equal(m.slide, 1)
  step()
  assert.equal(m.flash, 0)
  assert.ok(m.glow > 0)
  for (let i = 0; i < 120; i++) step()
  assert.equal(m.slide, WEAPON.slideLock)
  m.update(0.016, 'pistol', false, false, false, true)
  assert.equal(m.slide, 0)
  m.update(0.016, 'pistol', true, false, false, true)
  assert.notEqual(first, m.seed)
}
{
  const e = new FireEvents()
  for (const id of ['pistol', 'carbine']) {
    e.notify(id, 'shot')
    e.hostFire()
    e.notify(id, 'eject')
    e.consume()
    assert.ok(e.fired)
    assert.equal(e.count, 1)
    e.notify(id, 'eject')
    e.consume()
    assert.equal(e.count, 0)
    assert.equal(e.fired, false)
  }
  e.notify('revolver', 'switch')
  for (let i = 0; i < 3; i++) {
    e.hostFire()
    e.consume()
    assert.equal(e.count, 0)
  }
  e.notify('shotgun', 'switch')
  e.notify('shotgun', 'shot')
  e.consume()
  assert.equal(e.count, 0)
  e.notify('shotgun', 'eject')
  e.consume()
  assert.equal(e.count, 1)
  e.notify('revolver', 'switch')
  e.notify('revolver', 'eject')
  e.consume()
  assert.equal(e.count, 3)
  e.notify('revolver', 'eject')
  e.notify('__proto__', 'shot')
  e.consume()
  assert.equal(e.count, 0)
  assert.equal(e.fired, false)
}
{
  assert.equal(CASES, 12)
  assert.equal(PUFFS, 16)
  for (const profile of Object.values(profiles)) {
    const c = eject([0, 2.55, -0.28], { right: [1,0,0], up: [0,1,0], forward: [0,0,-1] },
      { x: 0, z: 0 }, rng(71))
    assert.ok(c.velocity[0] > 0 && c.tumble > 0)
    let bounced = false
    for (let i = 0; i < 300; i++) {
      const falling = c.velocity[1] < 0
      advanceCase(c, 1.2 + profile.radius - BRASS.radius, 1 / 60)
      if (falling && c.velocity[1] > 0) bounced = true
    }
    assert.ok(bounced && c.resting)
    assert.ok(Math.abs(c.at[1] - profile.radius - 1.2) < 1e-6)
    assert.equal(c.tilt, 0)
  }
}

{
  const reduced = new FireMotion(), stock = new Recoil(), out = pose()
  stock.fire(rng(1))
  for (let i = 0; i < 40; i++) {
    reduced.update(0.016, 'pistol', i === 0, false, true, true)
    stock.step(0.016, out)
    assert.ok(Math.abs(reduced.offset.pitch + out.pitch) < 0.04)
    assert.ok(Math.abs(reduced.offset.z + out.z) < 0.01)
  }
  reduced.update(0.016, 'revolver', true, true, true, false)
  assert.equal(reduced.slide, 0)
  reduced.update(0.016, 'carbine', false, false, true, false)
  assert.equal(reduced.flash + reduced.trigger + reduced.slide, 0)
}
