import assert from 'node:assert/strict'
import { SLIP as C, advanceSlip, fumble, knock, land, makeSlip, type Slip } from './cameraSlip.ts'

const near = (a: number, b: number, by: number, why?: string) => assert.ok(Math.abs(a - b) < by, `${why ?? ''} ${a} vs ${b}`)
function run(s: Slip, seconds: number, free: boolean, dt = 1 / 60, each?: () => void) {
  for (let i = Math.round(seconds / dt); i > 0; i--) {
    advanceSlip(s, free, 0.5, dt)
    each?.()
  }
  return s
}
const crooked = (way = 1) => {
  const s = makeSlip()
  knock(s, way, 0.5)
  return s
}

// Left alone, nothing moves.
const still = run(makeSlip(), 10, true)
assert.deepEqual([still.roll, still.rest, still.reach], [0, 0, 0])

for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.075]) {
  // A hit turns it the way the hand went, it rattles, and it stays there.
  for (const way of [1, -1]) {
    let furthest = 0
    const s = crooked(way)
    run(s, 1.5, false, dt, () => { furthest = Math.max(furthest, s.roll * way) })
    near(s.roll, way * C.blow, 1e-3, 'stays crooked')
    assert.ok(furthest < C.blow * 1.3, `swings too far ${furthest}`)
    near(run(s, 20, false, dt).roll, way * C.blow, 1e-6, 'for as long as there is no time to see to it')
  }

  // Then the hand comes up, turns it, and goes back.
  const s = run(crooked(), 1, false, dt)
  let most = 0, early = 0
  run(s, C.wait - 0.1, true, dt, () => { early = Math.max(early, s.reach) })
  assert.equal(early, 0, 'not before there has been a quiet moment')
  run(s, C.fix + 0.4, true, dt, () => {
    most = Math.max(most, s.reach)
    if (s.reach < 0.9 && s.rest === s.from) near(s.roll, C.blow, 0.01, 'turns only once it is held')
  })
  assert.ok(most > 0.95, `the hand gets there, ${most}`)
  assert.equal(s.reach, 0)
  assert.equal(s.fixing, null)
  near(s.roll, 0, C.left + 1e-3, 'level again')
  assert.equal(run(s, 10, true, dt, () => assert.equal(s.reach, 0)).fixing, null, 'near enough is left alone')
}

// Swipes from alternate hands add up, and never past the limit.
const mauled = makeSlip()
for (let i = 0; i < 30; i++) {
  knock(mauled, i % 2 ? -1 : 1, i % 3 / 2)
  assert.ok(mauled.rest > 0 && mauled.rest <= C.most, `${mauled.rest}`)
}
assert.ok(mauled.rest > C.blow)

// A hand on the wearer's back or shoulder never touches the lens.
const behind = makeSlip()
knock(behind, C.front, 1)
knock(behind, -C.front, 1)
assert.equal(behind.rest, 0)

// Landing on it knocks it further, whichever way it had already gone.
for (const way of [1, -1]) {
  const s = crooked(way)
  land(s)
  assert.equal(s.rest, way * C.fall)
}

// Anything that comes up sends the hand straight back and leaves the lens as it was.
for (const interrupt of ['busy', 'hit'] as const) {
  const s = run(crooked(), C.wait + 0.3 * C.fix, true)
  assert.ok(s.reach > 0.5)
  if (interrupt === 'hit') knock(s, 1, 0.5)
  const { rest } = s
  let last = s.reach
  run(s, C.drop + 0.05, false, 1 / 60, () => {
    assert.ok(last - s.reach < 0.1, 'no jump')
    last = s.reach
  })
  assert.equal(s.reach, 0)
  assert.equal(s.rest, rest)
  assert.equal(fumble(s), 0)
}

// No time passing is no change.
const paused = crooked(), before = { ...paused }
advanceSlip(paused, true, 0.5, 0)
assert.deepEqual(paused, before)
console.log('camera slip ok')
