import assert from 'node:assert/strict'
import { makeZombie, place } from '../bodycam-trial/zombieBrain.ts'
import { GUNS, gunDamage } from '../../game/rules/guns.ts'
import { fits, START } from './layout.ts'
import { BAYS } from './line.ts'
import { deployment, LAST_WAVE, Reclamation, strength, TOTAL, wound } from './reclamation.ts'
import { Loadout } from './loadout.ts'

assert.equal(TOTAL, 49)
assert.equal(LAST_WAVE, 10)
const run = new Reclamation()
assert.deepEqual(run.checkpoint, START)
run.engage()
assert.equal(run.phase, 'loading')
run.phase = 'ready'
assert.equal(run.hurt(40), false)
assert.ok(!run.entered(START.x, START.z))
run.engage()
for (const [bay, z] of BAYS.entries()) {
  assert.equal(run.secured, bay)
  assert.equal(run.remaining, strength(bay))
  assert.ok(fits(run.checkpoint.x, run.checkpoint.z))
  if (bay) {
    assert.ok(!run.entered(run.checkpoint.x, run.checkpoint.z))
    assert.ok(!run.entered(1.9, z + 3), 'hold while the player rounds the blind corner')
  }
  assert.ok(run.entered(0.3, z + 3))
  assert.equal(run.update(0.05, z - 5), undefined, 'running ahead cannot skip enemies')
  const posts = Array.from({ length: run.remaining }, (_, i) => deployment(bay, i))
  for (const p of posts) {
    assert.ok(fits(p.x, p.z))
    assert.ok(posts.every(q => q === p || Math.hypot(q.x - p.x, q.z - p.z) > 0.7))
  }
  // A wipe only resets the contested bay. Simultaneous hits are debounced.
  run.kill()
  assert.ok(run.hurt(22))
  assert.ok(!run.hurt(22))
  run.update(0.8, z)
  assert.ok(run.hurt(100))
  run.kill()
  assert.equal(run.update(1, z), undefined)
  assert.equal(run.update(3, z), 'retry')
  assert.equal(run.remaining, strength(bay))
  assert.equal(run.secured, bay)
  assert.equal(run.health, 100)
  run.engage()
  for (const _ of posts) run.kill()
  assert.equal(run.update(0.1, z), undefined, 'must advance onto cleared ground')
  assert.equal(run.update(0.1, z - 14), undefined, 'cannot summon the next rank underfoot')
  assert.equal(run.update(0.1, z - 4), bay === BAYS.length - 1 ? 'won' : 'captured')
}
assert.equal(run.secured, 7)
assert.ok(!run.hurt(120))
assert.equal(run.update(30, -104), undefined)

const o = makeZombie(10)
const shoot = (id: 'rifle' | 'pistol' | 'shotgun', part: 'limb' | 'torso' | 'head') =>
  wound(o, part, gunDamage(GUNS[id], part, 4), 0, -1)
place(o, 0, 0, 0, 'shamble')
assert.ok(!shoot('rifle', 'limb'))
assert.equal(o.mode, 'stagger')
assert.ok(shoot('pistol', 'torso'))
assert.ok(!shoot('rifle', 'head'), 'a dead body cannot count twice')
place(o, 0, 0, 0, 'shamble')
assert.ok(shoot('rifle', 'torso'))
place(o, 0, 0, 0, 'shamble')
assert.ok(shoot('pistol', 'head'))
place(o, 0, 0, 0, 'shamble')
for (let i = 0; i < 4; i++) assert.equal(shoot('shotgun', 'torso'), i === 3)

// The horde variant queues the bolt as soon as the trigger is accepted.
const kit = new Loadout()
for (let i = 0; i < kit.capacity; i++) {
  assert.equal(kit.pull(), 'fired')
  assert.ok(kit.cycle())
  for (let n = 0; n < 20; n++) kit.step(0.075)
}
assert.equal(kit.pull(), 'empty')
assert.ok(kit.reload())
