import assert from 'node:assert/strict'
import { GUNS } from '../../game/rules/guns.ts'
import { ACTION, RifleAction, type ActionEvent } from './rifleAction.ts'

const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) <= e
function run(r: RifleAction, seconds: number, dt = 1 / 60) {
  const events: ActionEvent[] = []
  for (let t = 0; t < seconds - 1e-9; t += dt) events.push(...r.step(Math.min(dt, seconds - t)))
  return events
}

// The trench game's own rifle numbers.
assert.equal(ACTION.capacity, GUNS.rifle.mag)
assert.ok(near(ACTION.settle + ACTION.cycle, GUNS.rifle.interval))
assert.ok(near(2 * ACTION.chargerTime + ACTION.close, GUNS.rifle.reload))

// One shot: settle, work the bolt, ready again after the rifle's interval.
{
  const r = new RifleAction()
  assert.equal(r.pull(), 'fired')
  assert.equal(r.ammo, ACTION.capacity - 1)
  assert.equal(r.chambered, false)
  assert.equal(r.pull(), 'busy')
  assert.equal(r.cycle(), true)
  const events = run(r, GUNS.rifle.interval - 0.02)
  assert.deepEqual(events, ['bolt_up', 'bolt_back', 'eject', 'bolt_fwd', 'chamber', 'bolt_down'])
  assert.notEqual(r.phase, 'ready')
  run(r, 0.03)
  assert.equal(r.phase, 'ready')
  assert.equal(r.chambered, true)
  assert.equal(r.shots, 1)
}

// The bolt and hands: handle up before the bolt comes back, all home at the end.
{
  const r = new RifleAction()
  r.pull()
  r.cycle()
  run(r, ACTION.settle + ACTION.cycle * 0.1)
  let f = r.frame()
  assert.ok(f.lift > 0.2 && f.travel === 0 && f.toBolt > 0.8)
  run(r, ACTION.cycle * 0.3)
  f = r.frame()
  assert.ok(f.lift === 1 && f.travel === 1)
  run(r, 1)
  f = r.frame()
  assert.deepEqual([f.lift, f.travel, f.toBolt, f.working, f.reloading], [0, 0, 0, 0, 0])
}

// A long frame loses no beat.
{
  const r = new RifleAction()
  r.pull()
  r.cycle()
  assert.deepEqual(r.step(5), ['bolt_up', 'bolt_back', 'eject', 'bolt_fwd', 'chamber', 'bolt_down'])
  assert.equal(r.phase, 'ready')
}

// Ten rounds, then the bolt stays open on an empty magazine.
{
  const r = new RifleAction()
  for (let i = 0; i < ACTION.capacity; i++) {
    assert.equal(r.pull(), 'fired', `round ${i + 1}`)
    r.cycle()
    run(r, GUNS.rifle.interval + 0.01)
  }
  assert.equal(r.ammo, 0)
  assert.equal(r.phase, 'open')
  assert.equal(r.pull(), 'empty')
  const f = r.frame()
  assert.ok(f.lift === 1 && f.travel === 1)
  // Two chargers and a close: the trench rifle's reload time.
  assert.equal(r.reload(), true)
  assert.ok(near(r.reloadLength, GUNS.rifle.reload))
  assert.ok(near(r.reloadRemaining, GUNS.rifle.reload))
  assert.equal(r.cycle(), false)
  const events = run(r, GUNS.rifle.reload - 0.05)
  assert.deepEqual(events, ['clip', 'strip', 'clip', 'strip', 'bolt_fwd', 'chamber', 'bolt_down'])
  assert.equal(r.phase, 'reload')
  run(r, 0.1)
  assert.equal(r.phase, 'ready')
  assert.equal(r.ammo, ACTION.capacity)
  assert.equal(r.chambered, true)
}

// Topping up: opening the bolt throws the chambered round, one charger refills.
{
  const r = new RifleAction()
  assert.equal(r.reload(), false, 'already full')
  r.pull()
  r.cycle()
  run(r, 2)
  r.pull()
  r.cycle()
  run(r, 2)
  assert.equal(r.ammo, 8)
  assert.equal(r.reload(), true)
  assert.equal(r.pull(), 'busy')
  assert.equal(r.reload(), false, 'already reloading')
  assert.ok(near(r.reloadLength, ACTION.open + ACTION.chargerTime + ACTION.close))
  const events = run(r, r.reloadLength + 0.05)
  assert.deepEqual(events, ['bolt_up', 'bolt_back', 'eject_live', 'clip', 'strip', 'bolt_fwd', 'chamber', 'bolt_down'])
  assert.equal(r.ammo, ACTION.capacity)
  assert.equal(r.phase, 'ready')
}

// Mid-reload frames: the left hand fetches the charger, the right holds the bolt.
{
  const r = new RifleAction()
  for (let i = 0; i < 10; i++) { r.pull(); r.cycle(); run(r, 1.1) }
  r.reload()
  run(r, ACTION.chargerTime * 0.6)
  const f = r.frame()
  assert.ok(f.chargerVisible && f.charger === 1 && f.strip > 0 && f.toCharger === 1 && f.toBolt === 1 && f.reloading === 1)
}

// The trigger finger presses and resets.
{
  const r = new RifleAction()
  r.pull()
  assert.equal(r.frame().trigger, 1)
  run(r, ACTION.trigger + 0.01)
  assert.equal(r.frame().trigger, 0)
}

console.log('bodycam trench warfare rifle action tests passed')
