import assert from 'node:assert/strict'
import { generator } from './asylum.ts'
import { POINTING, pointShot, pointingError, settleHands, steadyHands, type Hands } from './pointShooting.ts'
import { firstHit, type Capsule } from './zombieBrain.ts'

const still = () => steadyHands(0)
const error = (h: Partial<Hands>, speed = 0) => pointingError({ ...still(), ...h }, speed)

// Every distraction costs accuracy, and together they cost more.
const calm = error({})
assert.equal(calm, POINTING.steady)
assert.ok(calm < error({}, 1) && error({}, 1) < error({}, 1.85) && error({}, 1.85) < error({}, 3.6))
for (const h of [{ heat: 1 }, { blow: 1 }, { turn: 1 }]) assert.ok(error(h) > 2 * calm)
assert.ok(error({ heat: 1, blow: 1, turn: 1 }, 3.6) > error({ blow: 1 }, 3.6))
assert.equal(error({}, 3.6), error({}, 9)) // no worse past a full sprint

// A burst builds up, never past full, and dies away. The same at any frame rate.
function after(fps: number, seconds: number, from: Partial<Hands>) {
  const h = { ...still(), ...from }
  for (let i = 0; i < Math.round(fps * seconds); i++) settleHands(h, h.yaw, 1 / fps)
  return h
}
assert.ok(Math.abs(after(30, 0.4, { heat: 1 }).heat - after(120, 0.4, { heat: 1 }).heat) < 1e-9)
assert.ok(after(60, 1.2, { heat: 1, blow: 1, turn: 1 }).heat < 0.02)
const burst = still()
for (let i = 0; i < 12; i++) {
  pointShot(burst, 0, () => 0.5)
  assert.ok(burst.heat <= 1)
  settleHands(burst, 0, 0.15)
}
assert.ok(burst.heat > 0.5)

// Turning counts by its rate, the short way round, and a paused frame is harmless.
const spun = still()
for (let i = 0; i < 20; i++) settleHands(spun, spun.yaw + 6 / 60, 1 / 60)
assert.ok(spun.turn > 0.95)
const wrapped = steadyHands(Math.PI - 0.001)
settleHands(wrapped, -Math.PI + 0.001, 1 / 60)
assert.ok(wrapped.turn < 0.02)
settleHands(wrapped, 2, 0)
assert.ok(Number.isFinite(wrapped.turn) && wrapped.turn < 0.02)

// The pattern is centred, and nothing goes past the cut-off.
const random = generator(5)
let right = 0, up = 0, widest = 0
for (let i = 0; i < 20000; i++) {
  const shot = pointShot(still(), 0, random)
  right += shot.right / 20000
  up += shot.up / 20000
  widest = Math.max(widest, Math.hypot(shot.right, shot.up))
}
assert.ok(Math.hypot(right, up) < 0.03 * calm, 'a steady shot has no bias')
assert.ok(widest <= POINTING.most * calm + 1e-12)
for (const r of [0, 1 - 2 ** -32]) assert.ok(Number.isFinite(pointShot(still(), 0, () => r).right))

// What it does to a fight: how often a shot aimed at the chest lands.
function lands(range: number, speed: number, gap: number, h: Partial<Hands> = {}) {
  const chest: Capsule[] = [{ a: [0, 0.95, -range], b: [0, 1.35, -range], radius: 0.165, part: 'torso' }]
  let hits = 0
  const hands = { ...still(), ...h }
  for (let i = 0; i < 4000; i++) {
    settleHands(hands, 0, gap)
    Object.assign(hands, h)
    const { right, up } = pointShot(hands, speed, random)
    const flat = Math.cos(up)
    if (firstHit([0, 1.2, 0], [Math.sin(right) * flat, Math.sin(up), -Math.cos(right) * flat], chest)) hits++
  }
  return hits / 4000
}
const table = {
  'second tap, 6 m': lands(6, 0, 0.15, { heat: 0.41 }),
  'steady, 6 m': lands(6, 0, 1), 'walking, 6 m': lands(6, 1.85, 1), 'burst, 6 m': lands(6, 0, 0.15),
  'sprinting, 6 m': lands(6, 3.6, 1), 'sprinting burst, 6 m': lands(6, 3.6, 0.15), 'just hit, 1.2 m': lands(1.2, 0, 0.15, { blow: 1 }),
}
console.log('chest hits:', Object.entries(table).map(([k, v]) => `${k} ${(100 * v).toFixed(0)}%`).join(', '))
assert.ok(table['steady, 6 m'] > 0.99, 'a planted shot down the hall can be relied on')
assert.ok(table['walking, 6 m'] > 0.95)
assert.ok(table['second tap, 6 m'] > 0.95)
assert.ok(table['burst, 6 m'] < 0.97 && table['burst, 6 m'] > 0.7)
assert.ok(table['sprinting, 6 m'] < 0.75 && table['sprinting, 6 m'] > 0.35)
assert.ok(table['just hit, 1.2 m'] > 0.98, 'a zombie on top of you is never missed by bad luck')
console.log('bodycam point shooting: ok')
