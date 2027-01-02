import assert from 'node:assert/strict'
import { BREATH, breathPose, breathe, lungs, startBreath, startle, type Gasp } from './breath.ts'
import { WeaponAnimator, breathSway, pose } from './weaponAnim.ts'
import { BREATH_LENGTH, gasp } from './foley.ts'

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

// Follow one breath through the actual two-handed grip. The exhale cue
// marks the top of the chest rise, then the shoulders finish settling.
function gripCycle(dt: number, effort: number, reducedMotion = false, extend = false) {
  const o = { ...startBreath(), effort }
  const animator = new WeaponAnimator()
  const input = {
    speed: 0, stride: 0, yaw: 0, pitch: 0, extend, reducedMotion, fov: 95, aspect: 16 / 9,
    weapon: { ammo: 12, capacity: 12, shots: 0, cooldown: 0, reloadRemaining: 0, reloadTime: 1.25 },
  }
  // A second, identically posed rig isolates the breath from raising the arms.
  const still = new WeaponAnimator()
  let out = 0, lowest = 0, drop = 0
  for (let frame = 1; frame * dt < 5; frame++) {
    const cue = breathe(o, 0, dt)
    if (cue?.way === 'in') break
    if (cue?.way === 'out') out = frame * dt
    const { armBreath } = breathPose(o, reducedMotion)
    const gun = animator.update(dt, { ...input, armBreath }).gun
    const reference = still.update(dt, { ...input, armBreath: 0 }).gun
    assert.ok(gun.y <= reference.y && gun.z >= reference.z && gun.pitch <= reference.pitch)
    assert.equal(gun.yaw, reference.yaw)
    if (reference.y - gun.y > drop) {
      drop = reference.y - gun.y
      lowest = frame * dt
    }
  }
  assert.ok(out > 0 && lowest >= out && lowest - out < 0.16)
  return { out, drop }
}

for (const dt of [0.075, 1 / 30, 1 / 144]) {
  const rest = gripCycle(dt, 0), hard = gripCycle(dt, run.effort)
  assert.ok(rest.drop > 0.002 && rest.drop < 0.0023)
  assert.ok(hard.drop > 2 * rest.drop && hard.drop < 0.0062 && hard.out < rest.out / 2)
  assert.ok(Math.abs(gripCycle(dt, run.effort, true).drop / hard.drop - 0.35) < 1e-6)
  assert.ok(gripCycle(dt, run.effort, false, true).drop < 0.6 * hard.drop)
}

// Empty lungs hold still even as the standalone oscillator passes its peak.
assert.equal(breathSway(4.1 / 4, pose()).y, 0.0021)
assert.equal(Math.abs(breathSway(4.1 / 4, pose(), 0).y), 0)

// Each breath is a clean sound that starts and ends on silence.
for (const way of ['in', 'out'] as const) {
  const d = gasp(22050, 31, way)
  assert.equal(d.length, Math.ceil(22050 * BREATH_LENGTH))
  assert.ok(d.every(Number.isFinite))
  assert.ok(Math.abs(d[0]) < 0.01 && d[d.length - 1] === 0)
  assert.ok(d.some(v => Math.abs(v) > 0.4) && d.every(v => Math.abs(v) <= 0.5001))
}

console.log('bodycam trial breathing tests passed')
