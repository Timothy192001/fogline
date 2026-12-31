import assert from 'node:assert/strict'
import { Assault, guardCount, localX, MAX_GUARD, PITCH, pressure, slotFor } from './assault.ts'
import { fits, START } from './layout.ts'

const start = () => ({ x: Number(START.x), y: 0, z: Number(START.z) })
const p = start()
const assault = new Assault(() => 0.99) // misses isolate the player's contribution
const events: string[] = []
assault.emit = e => { events.push(e.kind) }
const frame = (dx = 0, dz = 0) => {
  assault.walk(p, dx, dz, 1 / 60)
  assault.tick(1 / 60, p)
}
const until = (condition: () => boolean, dx = 0) => {
  for (let i = 0; i < 1500 && !condition(); i++) frame(dx)
  assert.ok(condition(), 'stage reached in time')
}
for (let i = 0; i < 130; i++) frame(-0.04)
assert.equal(assault.stage, 'ready')
assert.ok(fits(p.x, p.z))
assert.equal(events.length, 0)
until(() => assault.phase === 'advance')
assert.deepEqual(events, ['whistle'])
until(() => assault.stage === 'climb', -0.055)
until(() => assault.stage === 'cross')
assert.equal(p.y, 2)
assert.ok(assault.squad.some(m => m.y > 1))
assert.ok(assault.squad.some(m => m.y < 2))
until(() => assault.stage === 'drop', -0.055)
assert.ok(events.includes('shot'))
until(() => assault.stage === 'clear')
assert.ok(fits(localX(p.x), p.z))
assert.equal(p.y, 0)
assert.equal(assault.phase, 'advance', 'entry alone cannot take a defended trench')
until(() => assault.squad.every(m => m.stage === 'clear'))
assert.equal(assault.remaining, guardCount(1))

const clear = () => {
  for (const guard of assault.guards) {
    if (!guard.hp) continue
    const from = { x: guard.x + 3, y: guard.y + 1.3, z: guard.z }
    const dir = { x: -1, y: 0, z: 0 }
    assert.equal(assault.shoot(from, dir, 2.9), false, 'a wall stops the shot')
    assert.ok(assault.shoot(from, dir, 4))
    assert.equal(guard.hp, 0)
  }
}
clear()
frame()
assert.equal(assault.phase, 'secured')
assert.equal(assault.section, 1)
const capturedX = p.x
until(() => assault.section === 2)
assert.equal(p.x, capturedX + PITCH)
assert.equal(assault.phase, 'forming')
assert.equal(assault.remaining, guardCount(2))
assert.ok(assault.squad.every(m => m.hp && m.stage === 'ready'))
assert.ok(pressure(2) > pressure(1))
assert.ok(pressure(5000) < 2)

const pool = assault.men.slice()
for (let section = 2; section < 1002; section++) {
  const slots = [-1, 0, 1].map(offset => slotFor(section + offset))
  assert.equal(new Set(slots).size, 3)
  assert.equal(slots[0], slotFor(section + 2), 'old rear rotates to the front')
  assert.equal(slots[2], slotFor(section + 1), 'visible approach becomes the active field')
  assert.equal(assault.section, section)
  assert.ok(assault.remaining <= MAX_GUARD)
  assault.tick(3.5, p)
  clear()
  frame()
  assert.equal(assault.phase, 'advance', 'empty trench still needs boots on the boards')
  until(() => assault.phase === 'secured', -0.06)
  assault.tick(3, p)
  assert.ok(fits(p.x, p.z), 'new local origin stays on the floor')
  assert.equal(assault.men.length, pool.length)
  pool.forEach((m, i) => assert.equal(assault.men[i], m))
}
assault.tick(4, p)
assault.hurt(p, 100)
assert.equal(assault.phase, 'down')
assault.tick(3, p)
assert.equal(assault.section, 1002, 'retry the current line')
assert.equal(assault.health, 100)
assert.deepEqual(p, start())
assert.equal(events.filter(e => e === 'capture').length, 1001)

// Walk and run, long frames and high refresh, the second bay and its recess.
for (const [z, dt] of [[2.55, 1 / 144], [-10, 1 / 30], [-16, 0.075]]) {
  const run = new Assault(() => 0.97)
  const pos = start()
  run.tick(3.5, pos)
  for (let t = 0; t < 28 && run.stage !== 'clear'; t += dt) {
    const side = run.stage === 'cross' ? Math.max(-3.6 * dt, z - pos.z) : 0
    run.walk(pos, -1.85 * dt, side, dt)
    run.tick(dt, pos)
  }
  assert.equal(run.stage, 'clear')
  assert.ok(fits(pos.x + PITCH, pos.z))
  assert.ok(Math.abs(pos.z - z) < 0.01)
}

// Under fire, a player behind the parapet is screened while soldiers above
// it are valid targets. Confirm actual shot damage and a finite retry.
{
  const fight = new Assault(() => 0.08)
  const pos = start()
  for (let i = 0; i < 420; i++) fight.tick(1 / 60, pos)
  assert.equal(fight.health, 100)
  assert.ok(fight.squad.some(m => m.hp < 100))
}
console.log('bodycam trench warfare assault tests passed')
