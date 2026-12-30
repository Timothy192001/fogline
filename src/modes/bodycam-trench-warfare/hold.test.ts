import assert from 'node:assert/strict'
import { GUNS } from '../../game/rules/guns.ts'
import { HOLD, Hold, OFFSET, STANCE, portFor, scatter, spread, type HoldInput } from './hold.ts'

const still: HoldInput = {
  time: 0, aiming: false, speed: 0, stride: 0, yaw: 0, pitch: 0, clearance: 1.5, working: 0, reloading: 0, reducedMotion: false,
}
const settle = (h: Hold, input: Partial<HoldInput>, seconds = 3) => {
  let p = h.step(0, { ...still, ...input })
  for (let t = 0; t < seconds; t += 1 / 60) p = h.step(1 / 60, { ...still, ...input, time: t })
  return { ...p }
}

// Every stance keeps the rifle low and in front of the chest lens.
for (const [name, s] of Object.entries(STANCE)) {
  assert.ok(s.y < -0.2 && s.z < -0.15, `${name} is below and ahead of the lens`)
}
// Pointed, the barrel's vanishing point sits in the middle of the picture
// (within a few degrees of the view axis), and nearer it than at the carry.
assert.ok(Math.abs(STANCE.point.pitch) < 0.05 && Math.abs(STANCE.point.yaw) < 0.12)
assert.ok(Math.hypot(STANCE.point.pitch, STANCE.point.yaw) < Math.hypot(STANCE.carry.pitch, STANCE.carry.yaw))
assert.ok(STANCE.point.y > STANCE.carry.y, 'pointing draws the rifle up')
assert.ok(STANCE.carry.pitch < 0 && STANCE.run.pitch < STANCE.carry.pitch, 'muzzle low at the carry, lower at a run')
assert.ok(OFFSET.port.pitch > 0.5, 'high port lifts the muzzle')

// Spread: the trench game's hip spread at the carry, tighter pointed, wider moving.
const deg = (r: number) => (r * 180) / Math.PI
assert.ok(Math.abs(deg(spread(0, 0)) - GUNS.rifle.hipSpread) < 1e-9)
assert.ok(spread(1, 0) < spread(0, 0) / 2)
assert.ok(spread(1, 1.85) > spread(1, 0))
for (let i = 0; i < 50; i++) {
  const s = scatter(0.03, i / 49, (i * 7 % 13) / 13)
  assert.ok(Math.hypot(s.yaw, s.pitch) <= 0.03 + 1e-12)
}
{
  const s = scatter(0.03, 0, 0.5)
  assert.ok(Math.abs(s.yaw) + Math.abs(s.pitch) === 0, 'no scatter at the centre')
}

// High port as a wall comes close.
assert.equal(portFor(1.5), 0)
assert.equal(portFor(HOLD.reach), 0)
assert.equal(portFor(0), 1)
assert.ok(portFor(0.8) > 0 && portFor(0.8) < 1)

// Settles to the carry at rest, rises to point, drops when running or reloading.
{
  const h = new Hold()
  const carry = settle(h, {})
  assert.ok(Math.abs(carry.y - STANCE.carry.y) < 0.01 && Math.abs(carry.pitch - STANCE.carry.pitch) < 0.03)
  assert.ok(h.aim < 1e-6)
  const pointed = settle(h, { aiming: true })
  assert.ok(h.aim > 0.99)
  assert.ok(Math.abs(pointed.y - STANCE.point.y) < 0.01 && Math.abs(pointed.pitch - STANCE.point.pitch) < 0.03)
  settle(h, { aiming: true, speed: 3.4 }, 2)
  assert.ok(h.run > 0.99 && h.aim < 0.01, 'no pointing at a run')
  settle(h, { aiming: true, reloading: 1 }, 2)
  assert.ok(h.aim < 0.01, 'no pointing while loading')
  const port = settle(h, { clearance: 0.2 }, 2)
  assert.ok(h.port > 0.9 && port.pitch > 0.6, 'high port against a wall')
}

// Reduced motion keeps the walk swing small.
{
  const swing = (reducedMotion: boolean) => {
    const h = new Hold()
    let min = Infinity, max = -Infinity
    for (let i = 0; i < 240; i++) {
      const p = h.step(1 / 60, { ...still, time: i / 60, speed: 1.85, stride: (i / 60) * 1.85, reducedMotion })
      if (i > 60) { min = Math.min(min, p.x); max = Math.max(max, p.x) }
    }
    return max - min
  }
  assert.ok(swing(true) < swing(false) * 0.5)
}

console.log('bodycam trench warfare hold tests passed')
