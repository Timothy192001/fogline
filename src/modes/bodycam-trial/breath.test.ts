import assert from 'node:assert/strict'
import { BREATH, breathPose, breathe, lungs, startBreath, startle, type Gasp } from './breath.ts'
import { BREATH_LENGTH, breathAir, breathCurves } from './foley.ts'

function live(speed: number, time: number, dt = 1 / 60, o = startBreath()) {
  const heard: Gasp[] = []
  for (let i = 0; i < Math.round(time / dt); i++) {
    const g = breathe(o, speed, dt)
    if (g) heard.push(g)
  }
  return { o, heard }
}

// The first frame leaves the chest camera exactly where it was.
for (const value of Object.values(breathPose(startBreath(), false))) assert.equal(Math.abs(value), 0)
const paused = startBreath()
assert.equal(breathe(paused, 3.6, 0), null)
assert.deepEqual(paused, startBreath())

// Empty, full, empty, with no jump anywhere, winded or not.
for (const effort of [0, 0.5, 1]) {
  assert.equal(lungs({ phase: 0, effort }), 0)
  assert.equal(lungs({ phase: BREATH.inhale, effort }), 1)
  let last = 0
  for (let phase = 0; phase <= 1; phase += 0.001) {
    const now = lungs({ phase, effort })
    assert.ok(now >= 0 && now <= 1 && Math.abs(now - last) < 0.006)
    last = now
  }
  assert.ok(last < 1e-4)
}
assert.ok(lungs({ phase: 0.85, effort: 0 }) < 1e-9 && lungs({ phase: 0.85, effort: 1 }) > 0.05)

// In and out take turns, at the same pace on a slow phone and a fast desktop.
for (const dt of [0.075, 1 / 30, 1 / 144]) {
  const { heard } = live(0, 60, dt)
  assert.ok(heard.every((g, i) => g.way === (i % 2 ? 'in' : 'out')))
  assert.ok(Math.abs(heard.length - 2 * 60 * BREATH.restRate) <= 1)
}

// A run leaves the wearer winded, a walk does not, and it takes a while to pass.
const run = live(3.6, 12).o, walk = live(1.85, 30).o
assert.ok(run.effort > 0.85 && walk.effort < 0.25)
const early = live(0, 4, 1 / 60, { ...run }).o, late = live(0, 45, 1 / 60, { ...run }).o
assert.ok(early.effort > 0.55 && late.effort < 0.05)

// Shooting quickens it, but never past a run, and never calms a runner.
const shooter = startBreath()
startle(shooter)
assert.ok(shooter.effort > 0)
for (let i = 0; i < 40; i++) startle(shooter)
assert.equal(shooter.effort, BREATH.nerves)
const before = run.effort
startle(run)
assert.equal(run.effort, before)

/** Furthest each part of the pose moves over a few breaths. */
function reach(from: ReturnType<typeof startBreath>, reduced = false) {
  const o = { ...from }
  let pitch = 0, up = 0, pistol = 0
  for (let i = 0; i < 600; i++) {
    breathe(o, 0, 1 / 60)
    const p = breathPose(o, reduced)
    pitch = Math.max(pitch, Math.abs(p.pitch))
    up = Math.max(up, p.up)
    pistol = Math.min(pistol, p.pistol)
    // Small enough to shoot through: under ten centimetres at five metres.
    assert.ok(Math.abs(p.pitch) < 0.02 && Math.abs(p.yaw) < 0.006 && Math.abs(p.side) < 0.01)
  }
  return { pitch, up, pistol }
}
const calm = reach(startBreath()), winded = reach(run), reduced = reach(run, true)
assert.ok(calm.pitch > 0.004 && calm.up > 0.003 && calm.pistol < 0)
assert.ok(winded.pitch > 1.5 * calm.pitch && winded.up > 1.8 * calm.up)
assert.ok(reduced.pitch < 0.2 * winded.pitch)

// The audio ends at full or empty lungs, even when a frame crosses the
// boundary late. At rest the remaining pause must stay quiet.
for (const dt of [0.075, 1 / 30, 1 / 144]) {
  for (const effort of [0, 1]) {
    const o = { ...startBreath(), effort }
    const rate = effort ? BREATH.windedRate : BREATH.restRate
    let count = 0
    for (let t = 0; t < 12; t += dt) {
      const cue = breathe(o, effort ? 3.6 : 0, dt)
      if (!cue) continue
      count++
      assert.ok(cue.seconds > 0 && cue.seconds * 1.04 < BREATH_LENGTH)
      const phase = o.phase + cue.seconds * rate
      const full = cue.way === 'in'
      assert.ok(Math.abs(lungs({ phase, effort }) - Number(full)) < 1e-9)
      assert.ok(Math.abs(lungs({ phase: phase - 0.01, effort }) - Number(full)) > 1e-5)
      if (!full) assert.ok(effort ? Math.abs(1 - phase) < 1e-9 : 1 - phase > 0.18)
    }
    assert.ok(count >= 5)
  }
}

// The gain curve starts and ends on silence, including on a short pant.
for (const way of ['in', 'out'] as const) {
  const curve = breathCurves[way]
  assert.equal(curve[0], 0)
  assert.equal(curve.at(-1), 0)
  assert.ok(curve.every(x => x >= 0 && x <= 1) && Math.max(...curve) > 0.8)
  const d = breathAir(22050, 31, way)
  assert.equal(d.length, Math.ceil(22050 * BREATH_LENGTH))
  assert.ok(d.every(Number.isFinite))
  assert.ok(d.some(v => Math.abs(v) > 0.4) && d.every(v => Math.abs(v) <= 0.5001))
}

console.log('bodycam trial breathing tests passed')
