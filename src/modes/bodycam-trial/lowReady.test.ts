import assert from 'node:assert/strict'
import { LOW_READY as C, advanceCarry, lowered, makeCarry, threatened, type Moment } from './lowReady.ts'

const wearer = { x: 0, z: 0, fx: 0, fz: -1 }
assert.ok(threatened(wearer, [{ x: 0.5, z: -6 }]), 'down the hall')
assert.ok(!threatened(wearer, [{ x: 0, z: 4 }]), 'nobody can see behind them')
assert.ok(threatened(wearer, [{ x: 0, z: 1 }]), 'but a hand on the back is noticed')
assert.ok(!threatened(wearer, [{ x: 0, z: -C.range - 1 }]))
assert.ok(!threatened(wearer, []))
assert.ok(threatened(wearer, [{ x: 0, z: 0 }]), 'no distance is no division by zero')

const calm: Moment = { threat: false, busy: false, fired: false, speed: 0 }
const spook: Moment = { ...calm, threat: true }
function run(carry: ReturnType<typeof makeCarry>, moment: Moment, seconds: number, dt = 1 / 60) {
  for (let i = Math.round(seconds / dt); i > 0; i--) advanceCarry(carry, moment, dt)
  return carry
}
const up = () => run(makeCarry(), spook, 1)

for (const dt of [1 / 144, 1 / 60, 1 / 30]) {
  assert.equal(lowered(run(makeCarry(), calm, 5, dt)), 1, 'starts and stays low while the hall is quiet')
  assert.equal(lowered(run(makeCarry(), spook, C.notice * 0.7, dt)), 1, 'a reaction takes a moment')
  assert.equal(lowered(run(makeCarry(), spook, C.notice + C.raise + 2 * dt, dt)), 0, 'then the pistol is up')
  assert.equal(lowered(run(run(up(), spook, 0.1, dt), calm, C.linger - 2 * dt, dt)), 0, 'and lingers')
  assert.ok(run(up(), calm, C.linger + C.lower + 3 * dt, dt).low > 0.999, 'before it goes down')
}

// A glimpse shorter than the reaction leaves the hands alone, however often.
const glimpse = makeCarry()
for (let i = 0; i < 20; i++) {
  run(glimpse, spook, 0.1)
  run(glimpse, calm, 0.1)
}
assert.equal(lowered(glimpse), 1)

// A blind shot from low ready has the muzzle up on the frame of the flash.
const shot = makeCarry()
advanceCarry(shot, { ...calm, fired: true }, 1 / 60)
assert.ok(C.drop * lowered(shot) < 0.05, `muzzle ${C.drop * lowered(shot)} rad low`)
assert.equal(lowered(run(shot, calm, 0.3)), 0, 'and it stays up for the next one')
// It never drops an arm that is already up.
const second = up()
advanceCarry(second, { ...calm, fired: true }, 1 / 60)
assert.equal(lowered(second), 0)

// Reloading and holding the arms out need no zombie, and no reaction time.
assert.equal(lowered(run(makeCarry(), { ...calm, busy: true }, C.raise + 0.03)), 0)

// The running carry replaces this one. Together they would lose the pistol.
const runner = run(makeCarry(), { ...calm, speed: 3.6 }, 1.5)
assert.ok(lowered(runner) < 0.01)
assert.ok(lowered(run(runner, calm, 1)) > 0.99, 'and hands back afterwards')

// No jump on any other frame, whatever the hall does.
let last = 1, seed = 5
const busy = makeCarry()
for (let i = 0; i < 6000; i++) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  const phase = Math.floor(i / 97) % 5
  advanceCarry(busy, { threat: phase === 1 || seed % 7 === 0, busy: phase === 3, fired: false, speed: phase === 4 ? 3.6 : 0 }, 1 / 60)
  const now = lowered(busy)
  assert.ok(now >= 0 && now <= 1 && Math.abs(now - last) < 0.17, `step ${Math.abs(now - last)}`)
  last = now
}
console.log('lowReady: ok')
