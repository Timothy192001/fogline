import assert from 'node:assert/strict'
import { pressTrigger, startReload, tickWeapon, type WeaponState } from '../../weaponAnim.ts'
import { makeZombie, place, strike, type Capsule } from '../../zombieBrain.ts'
import { createLoadout, damageAt, defaults, gunSpec, offset, SWAP_TIME } from './handling.ts'
import { baseDamage, resolveVolley, type Projectile } from './volley.ts'

function setup() {
  const w: WeaponState = { capacity: 12, ammo: 12, shots: 0, cooldown: 0, reloadRemaining: 0, reloadTime: 1.25 }
  const guns = createLoadout(w)
  const tick = (dt: number) => {
    tickWeapon(w, dt)
    return guns.update(dt)
  }
  function fire() {
    const event = pressTrigger(w)
    if (event === 'shot') guns.shot()
    return event
  }
  return { w, guns, tick, fire }
}

// Reproduce the host ordering and hammer the trigger even on the handoff frame.
for (const fps of [15, 30, 60, 144]) {
  const { w, guns, tick, fire } = setup()
  for (const id of ['shotgun', 'revolver', 'carbine', 'pistol']) {
    const spec = defaults[id]
    assert.ok(guns.select(id, spec))
    assert.equal(guns.select('carbine', defaults.carbine), false)
    let frames = 0, changes = 0
    const before = w.shots
    while (guns.switching) {
      assert.equal(fire(), 'none')
      if (tick(1 / fps)) changes++
      assert.ok(guns.lower >= 0 && guns.lower <= 1)
      assert.ok(++frames <= fps)
    }
    assert.equal(changes, 1)
    assert.ok(Math.abs(frames / fps - SWAP_TIME) <= 1 / fps)
    assert.equal(guns.active, id)
    assert.equal(w.shots, before)
    assert.equal(w.capacity, spec.capacity)
    assert.equal(w.reloadTime, spec.reloadTime)
    if (id === 'revolver') {
      assert.equal(fire(), 'none') // shoulder must still recover from the preceding pump shot
      tick(0.41)
    }
    assert.equal(fire(), 'shot')
    assert.equal(fire(), 'none')
    tick(spec.interval - 0.001)
    assert.equal(fire(), 'none')
    tick(0.002)
    assert.equal(fire(), 'shot')
    assert.equal(w.ammo, spec.capacity - 2)
    assert.equal(w.shots, before + 2)
  }
  guns.select('shotgun', defaults.shotgun)
  tick(SWAP_TIME)
  assert.equal(w.ammo, 4)
  guns.restore()
  assert.equal(w.ammo, 10)
  assert.equal(w.reloadTime, 1.25)
}

{
  const { w, guns, tick, fire } = setup()
  fire()
  guns.select('shotgun', defaults.shotgun)
  tick(0.1)
  assert.ok(startReload(w))
  assert.equal(tick(0.15), false)
  assert.equal(guns.active, 'pistol')
  assert.equal(w.ammo, 11)
  assert.equal(guns.select('shotgun', defaults.shotgun), false)
  tick(1.1)
  assert.equal(w.ammo, 12)
  guns.select('shotgun', defaults.shotgun)
  tick(0.23)
  assert.ok(guns.lower > 0.99)
  tick(0.22)
  for (let i = 0; i < 6; i++) {
    assert.equal(fire(), 'shot')
    tick(0.86)
  }
  assert.equal(fire(), 'reload')
  assert.equal(guns.select('pistol', defaults.pistol), false)
  tick(2.39)
  assert.equal(w.ammo, 0)
  tick(0.02)
  assert.equal(w.ammo, 6)
  fire()
  guns.select('carbine', defaults.carbine)
  tick(SWAP_TIME)
  assert.equal(fire(), 'none') // swapping cannot bypass the pump cycle
  tick(0.41)
  assert.equal(fire(), 'shot')
  startReload(w)
  guns.restore()
  assert.equal(w.reloadRemaining, 0)
  assert.equal(w.capacity, 12)
  assert.equal(w.ammo, 12)
  assert.equal(w.cooldown, 0)
}

const body = (z: number): Capsule[] => [{ a: [0, -0.3, z], b: [0, 0.3, z], radius: 0.16, part: 'torso' }]
const shotgun = defaults.shotgun
const pellets: Projectile[] = Array.from({ length: shotgun.pellets }, (_, i) => {
  const { x, y } = offset(shotgun, i, 1.2)
  const d = Math.hypot(x, y, 1)
  return { direction: [x / d, y / d, -1 / d], wall: 15 }
})
assert.equal(new Set(pellets.map(p => p.direction.join(','))).size, 8)
const close = resolveVolley(shotgun, [0, 0, 0], pellets, [body(-5), body(-2)])
assert.equal(close.hits.size, 1)
assert.equal(close.misses.length, 0)
const hit = close.hits.get(1)!
assert.equal(hit.damage, shotgun.damage * 8)
const brain = makeZombie(99)
place(brain, 0, -2, 0, 'lurk')
brain.health += baseDamage(hit.part) - hit.damage
assert.ok(strike(brain, hit.part, 0, -1))
const far = resolveVolley(shotgun, [0, 0, 0], pellets, [body(-12)])
assert.ok(far.misses.length > 0 && far.hits.get(0)!.damage < 1)
assert.equal(resolveVolley(shotgun, [0, 0, 0], pellets, [body(-18)]).misses.length, 8)
assert.ok(damageAt(defaults.revolver, 4) > damageAt(defaults.carbine, 4))
assert.ok(damageAt(defaults.carbine, 16) > damageAt(defaults.pistol, 16))
assert.ok(defaults.carbine.spread < defaults.revolver.spread)
assert.equal(gunSpec('carbine', { interval: 0.08 }).interval, 0.15)
assert.equal(gunSpec('custom', { capacity: 7, damage: 2 }).capacity, 7)
