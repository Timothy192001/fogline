import assert from 'node:assert/strict'
import { GUNS } from '../../game/rules/guns.ts'
import { Loadout, MOUNT, THROW } from './loadout.ts'
import { spread } from './hold.ts'
import { START } from './layout.ts'

function advance(l: Loadout, seconds: number, dt = 1 / 60, held = false) {
  const beats: string[] = []
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    l.step(Math.min(dt, seconds - t), held)
    beats.push(...l.beats)
  }
  return beats
}

for (const dt of [0.075, 1 / 30, 1 / 144]) {
  const l = new Loadout()
  assert.equal(l.pull(), 'fired')
  assert.deepEqual(advance(l, 8, dt), [])
  assert.equal(l.rifle.phase, 'spent')
  assert.ok(!l.rifle.chambered)
  assert.ok(l.select('pistol'))
  assert.equal(l.pull(), 'busy')
  advance(l, 0.5, dt)
  assert.equal(l.ammo, 6)
  assert.equal(l.pull(), 'fired')
  assert.deepEqual(advance(l, 0.4, dt), [])
  assert.equal(l.ammo, 5)
  assert.ok(l.reload())
  assert.equal(l.select('rifle'), false)
  assert.deepEqual(advance(l, 1, dt), ['revolver_open', 'cases'])
  assert.equal(l.ammo, 0)
  assert.deepEqual(advance(l, 1.5, dt), ['loader', 'revolver_close'])
  assert.equal(l.ammo, 6)
  assert.ok(l.select('rifle'))
  advance(l, 0.6, dt)
  assert.equal(l.ammo, 9)
  assert.equal(l.pull(), 'busy')
  assert.deepEqual(advance(l, 1, dt), ['bolt_up', 'bolt_back', 'eject', 'bolt_fwd', 'chamber', 'bolt_down'])
  assert.equal(l.pull(), 'fired')
  advance(l, 0.25, dt)
  assert.ok(l.reload())
  assert.deepEqual(advance(l, 3, dt), ['bolt_up', 'bolt_back', 'eject', 'clip', 'strip', 'bolt_fwd', 'chamber', 'bolt_down'])
  assert.equal(l.ammo, 10)

  assert.ok(l.select('shotgun'))
  advance(l, 0.5, dt)
  assert.equal(l.pull(), 'fired')
  assert.deepEqual(advance(l, 0.9, dt), ['pump_back', 'hull', 'pump_fwd'])
  assert.ok(l.reload())
  advance(l, 0.3, dt)
  assert.equal(l.pull(), 'fired')
  assert.equal(l.ammo, 4)
  advance(l, 1, dt)
  for (let i = 0; i < 4; i++) {
    assert.equal(l.pull(), 'fired')
    advance(l, 0.9, dt)
  }
  assert.equal(l.pull(), 'empty')
  assert.ok(l.reload())
  advance(l, 0.75, dt)
  assert.equal(l.ammo, 1)
  assert.equal(l.pull(), 'busy')
  assert.deepEqual(advance(l, 4, dt), [...Array(5).fill('shell_in'), 'pump_back', 'pump_fwd'])
  assert.equal(l.ammo, 6)
  assert.ok(spread(1, 0, 'shotgun') > 4 * spread(1, 0, 'rifle'))

  assert.ok(!l.use(START.x, START.z))
  assert.ok(l.use(0, MOUNT.z))
  advance(l, 1, dt)
  assert.ok(l.mounted)
  assert.ok(!l.grenade())
  assert.ok(!l.next())
  const before = l.shots
  advance(l, 2.22, dt, true)
  assert.ok(Math.abs(l.shots - before - 20) <= 1)
  advance(l, 8, dt, true)
  assert.equal(l.shots - before, GUNS.mg.mag)
  assert.equal(l.ammo, 0)
  assert.ok(l.reload())
  assert.deepEqual(advance(l, 4, dt), ['pan_off', 'pan_on', 'bolt_fwd'])
  assert.equal(l.ammo, GUNS.mg.mag)
  assert.ok(l.use(0, MOUNT.z))
  advance(l, 1, dt)
  assert.equal(l.active, 'shotgun')
  for (let i = 0; i < 2; i++) {
    assert.ok(l.grenade())
    assert.ok(!l.grenade())
    assert.equal(l.pull(), 'busy')
    assert.deepEqual(advance(l, THROW.length + 0.1, dt), ['pin', 'throw'])
  }
  assert.ok(!l.grenade())
}
console.log('bodycam trench warfare loadout tests passed')
