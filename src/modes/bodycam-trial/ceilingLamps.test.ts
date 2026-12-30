import assert from 'node:assert/strict'
import { FOOTPRINT, HALL } from './asylum.ts'
import { CEILING_LAMPS, Pendulum, SWING, lampSheet, strikes } from './ceilingLamps.ts'

const lean = (p: Pendulum) => Math.hypot(p.x, p.z)
function run(p: Pendulum, seconds: number, fps = 60) {
  let most = 0
  for (let i = 0; i < Math.round(seconds * fps); i++) {
    p.advance(1 / fps)
    most = Math.max(most, lean(p))
  }
  return most
}

// Each hangs from its hook, clear of heads below and the ceiling above, even at full swing.
for (const { x: across, z, drop, lean: slip } of CEILING_LAMPS) {
  const { position } = lampSheet(drop, slip)
  assert.ok(position.every(Number.isFinite))
  assert.ok(z < HALL.near && z > HALL.end)
  let low = 0, longest = 0, high = -Infinity
  for (let i = 0; i < position.length; i += 3) {
    const [x, y, w] = position.slice(i, i + 3)
    low = Math.min(low, y)
    longest = Math.max(longest, Math.hypot(x, y, w))
    if (y < -0.2) for (const s of [-1, 1]) high = Math.max(high, x * s * Math.sin(SWING.most) + y * Math.cos(SWING.most))
  }
  assert.ok(HALL.height - longest > 2.05, `lamp at ${z} hangs too low`)
  assert.ok(low < -drop && high < 0, `lamp at ${z} swings into the ceiling`)
  assert.ok(Math.abs(across) + longest * Math.sin(SWING.most) < FOOTPRINT.x) // nor the walls
}

// A draught keeps every lamp moving, but only just.
for (const [i, { drop }] of CEILING_LAMPS.entries()) {
  const p = new Pendulum(drop, 4 * i)
  run(p, 20)
  const most = run(p, 30)
  assert.ok(most > 0.004 && most < 0.05, `draught swings it ${most}`)
}

// Only a loaded hook creaks, once at each strong reversal. The middle
// lamp answers a shot at spawn, then the weak swings and draught are quiet.
for (const fps of [15, 30, 60, 144]) {
  const p = new Pendulum(1.15, 4)
  p.blast(-0.75, -0.79, 4.9)
  const cues = []
  for (let i = 1; i <= 20 * fps; i++) {
    const strength = p.advance(1 / fps)
    if (strength > 0) cues.push({ time: i / fps, strength, z: p.z })
    assert.equal(p.advance(0), 0)
  }
  assert.equal(cues.length, 2)
  const [away, back] = cues
  assert.ok(Math.abs(away.time - 0.56) < 1 / fps + 0.01 && away.z < -0.14)
  assert.ok(Math.abs(back.time - 1.7) < 1 / fps + 0.02 && back.z > 0.1)
  assert.ok(back.strength < away.strength)
  p.push(0, SWING.bullet)
  const hit = Array.from({ length: Math.ceil(0.65 * fps) }, () => p.advance(1 / fps)).filter(Boolean)
  assert.deepEqual(hit, [1], 'a direct hit reaches the stop without chattering')
}

// A shot down the hall visibly rocks the middle lamp away from the gun, then it settles.
{
  const p = new Pendulum(1.15)
  p.blast(-0.75, -0.8, 4.9) // the gun is on the +Z side
  p.advance(0.2)
  assert.ok(p.z < -0.02)
  const most = run(p, 2)
  assert.ok(most > 0.08 && most < 0.25, `a shot swings it ${most}`)
  run(p, 25)
  assert.ok(run(p, 5) < 0.05)
}

// Further away is gentler, and a shot from right underneath goes nowhere in particular.
{
  const near = new Pendulum(1.15), far = new Pendulum(1.15), under = new Pendulum(1.15)
  near.blast(0, -1, 2)
  far.blast(0, -1, 9)
  under.blast(0, -1, 0)
  assert.ok(run(near, 1) > 2 * run(far, 1))
  assert.ok(run(under, 1) < 0.05)
  under.blast(0, 0, 0)
  assert.ok(Number.isFinite(run(under, 1)))
}

// Emptying magazines at it never swings it past the end of its flex.
{
  const p = new Pendulum(0.45)
  for (let i = 0; i < 60; i++) {
    p.push(0, -SWING.bullet)
    p.blast(0.2, -1, 0.6)
    assert.ok(run(p, 0.15) <= SWING.most + 1e-9)
  }
  run(p, 40)
  assert.ok(lean(p) < 0.05)
}

// Frame rate makes no odds.
{
  const ends = [20, 60, 144].map(fps => {
    const p = new Pendulum(1.15)
    p.push(0.3, -1)
    run(p, 3, fps)
    return p
  })
  for (const p of ends) assert.ok(Math.hypot(p.x - ends[0].x, p.z - ends[0].z) < 0.01)
}

// Only a shot that passes through the shade hits it.
{
  const at = [0, 2.5, -5] as const
  const d = Math.hypot(1, 5)
  assert.ok(strikes([0, 1.5, 0], [0, 1 / d, -5 / d], at))
  assert.ok(!strikes([0, 1.5, 0], [0, 0, -1], at))
  assert.ok(!strikes([0, 1.5, 0], [0, -1 / d, 5 / d], at)) // behind the gun
}
console.log('ceiling lamps: ok')
