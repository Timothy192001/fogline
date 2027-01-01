import assert from 'node:assert/strict'
import { CROUCH, makeDip, makeStance } from './stance.ts'

const near = (a: number, b: number, by = 1e-9) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`)

for (const hz of [13, 30, 60, 144]) {
  const dt = 1 / hz
  // Down and up in the time given, always the same way, never past either end.
  const stance = makeStance(1.46)
  assert.equal(stance.step(false, dt), 1.46)
  let height = 1.46, time = 0
  while (height > 1.02 + 1e-9) {
    const next = stance.step(true, dt)
    assert.ok(next < height)
    height = next
    time += dt
  }
  near(height, 1.02)
  assert.ok(time >= CROUCH.down - 1e-9 && time < CROUCH.down + dt + 1e-9, `down in ${time}`)
  near(stance.step(true, dt), 1.02)
  for (time = 0; height < 1.46 - 1e-9; time += dt) {
    const next = stance.step(false, dt)
    assert.ok(next > height)
    height = next
  }
  assert.ok(time >= CROUCH.up - 1e-9 && time < CROUCH.up + dt + 1e-9, `up in ${time}`)

  // Letting go halfway rises from there. Nothing jumps.
  const most = 1.5 * CROUCH.drop * dt / CROUCH.down + 1e-9
  let last = stance.step(false, dt)
  for (let i = 0; i < 4 * hz; i++) {
    const next = stance.step(i * dt % 0.23 < 0.12, dt)
    assert.ok(Math.abs(next - last) <= most)
    last = next
  }

  // The mount trails, sinks on arrival, and comes to rest exactly level.
  for (const calm of [false, true]) {
    const legs = makeStance(1.46), dip = makeDip(1.46)
    let high = 0, sunk = 0, fold = 0, end = dip(1.46, dt, calm)
    near(end.up, 0)
    near(end.pitch, 0)
    for (let t = 0; t < 1.5; t += dt) {
      end = dip(legs.step(true, dt), dt, calm)
      high = Math.max(high, end.up)
      sunk = Math.min(sunk, end.up)
      fold = Math.min(fold, end.pitch)
    }
    const scale = calm ? 0.16 : 1
    assert.ok(high > 0 && high < 0.04 * scale && sunk < 0 && sunk > -0.04 * scale, `${high} ${sunk}`)
    assert.ok(fold < 0 && fold >= -CROUCH.lean * scale)
    if (hz >= 60 && !calm) assert.ok(sunk < -0.008 && fold < -0.08, `${sunk} ${fold}`)
    near(end.up, 0, 1e-4)
    near(end.pitch, 0)
  }
}

// Standing never touches the speed. Crouched, no run, and no faster than asked.
const legs = makeStance(1.46)
for (const [x, z] of [[0, 0], [0, -1], [1, 1]]) assert.equal(legs.limit(3.6, x, z), 3.6)
legs.step(true, 1)
near(legs.limit(3.6, 0, -1), 1.05)
near(legs.limit(1.85, 0, -0.2), 1.05)
near(legs.limit(1.85, 1, 0), 0.9)
near(legs.limit(1.85, -1, 0), 0.9)
near(legs.limit(1.85, 0, 1), 0.75)
near(legs.limit(0.5, 0, -1), 0.5)
let previous = legs.limit(3.6, 0, -1)
for (let i = 0; i <= 720; i++) {
  const a = i * Math.PI / 360, limit = legs.limit(3.6, Math.sin(a), -Math.cos(a))
  assert.ok(limit >= 0.75 - 1e-9 && limit <= 1.05 + 1e-9 && Math.abs(limit - previous) < 0.01)
  previous = limit
}

// Half down is somewhere in between, so a sprint is shed rather than cut.
const slowing = makeStance(1.46)
slowing.step(true, CROUCH.down / 2)
near(slowing.limit(3.6, 0, -1), (3.6 + 1.05) / 2)
console.log('Bodycam stance tests passed')
