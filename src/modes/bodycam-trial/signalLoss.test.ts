import assert from 'node:assert/strict'
import { chance } from './discharge.ts'
import { SIGNAL, intact, makeSignal, tear, type Row } from './signalLoss.ts'

const damaged = (rows: Row[], age = 0) => rows.filter(r => age < r.heals)
const cover = (rows: Row[], age = 0) => damaged(rows, age).reduce((sum, r) => sum + r.to - r.from, 0) / SIGNAL.rows
assert.equal(damaged(intact()).length, 0)

let claws = 0, falls = 0
const tries = 400
for (let seed = 1; seed <= tries; seed++) {
  for (const kind of ['claw', 'ground'] as const) {
    const { slices, seconds } = SIGNAL[kind]
    const rows = tear(chance(seed), SIGNAL[kind])
    assert.equal(rows.length, SIGNAL.rows)
    for (const r of rows) {
      assert.ok(r.from >= 0 && r.to <= 1 && r.from <= 1 && r.to >= 0)
      assert.ok(Math.abs(r.x) <= SIGNAL.shift && Math.abs(r.y) <= SIGNAL.shift && r.heals <= seconds)
    }
    // The damage lasts its full time, only ever shrinks, and is then gone.
    assert.equal(Math.max(...rows.map(r => r.heals)), seconds)
    for (let t = 0, last = Infinity; t <= seconds; t += 0.02) {
      const now = cover(rows, t)
      assert.ok(now <= last)
      last = now
    }
    assert.equal(cover(rows, seconds), 0)
    // Reading order: a slice may only start late on its first row and stop
    // early on its last, so a full-width row has damage on both sides of it.
    const bands = rows.filter((r, i) => r.heals && r.from > 0 && rows[i + 1]?.from === 0)
    assert.ok(bands.length <= slices)
    // You can still see what is clawing at you.
    assert.ok(cover(rows) > 0.05 && cover(rows) < (kind === 'claw' ? 0.36 : 0.72), `${kind} ${cover(rows)}`)
    if (kind === 'claw') claws += cover(rows)
    else falls += cover(rows)
  }
}
assert.ok(falls > 1.5 * claws, 'the floor does more harm than a hand')

// Repeated clawing leaves the picture whole most of the time, at any frame rate.
for (const rate of [15, 30, 60, 144]) {
  const signal = makeSignal(chance(5))
  let broken = 0, frames = 0
  for (let t = 0, next = 0; t < 20; t += 1 / rate, frames++) {
    if (t >= next) {
      next += 0.4
      signal.knock('claw')
    }
    if (signal.broken) broken++
    signal.advance(1 / rate)
  }
  assert.ok(broken / frames > 0.2 && broken / frames < 0.5, `${rate} fps ${broken / frames}`)
}

// The fall always shows, even straight after the swipe that caused it.
const signal = makeSignal(chance(9))
assert.ok(!signal.broken)
assert.ok(signal.knock('claw') && signal.broken)
signal.advance(0.05)
assert.ok(!signal.knock('claw'))
assert.ok(signal.knock('ground') && signal.age === 0)
signal.advance(0)
assert.ok(signal.broken)
signal.advance(SIGNAL.ground.seconds)
assert.ok(!signal.broken)
