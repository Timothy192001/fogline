import assert from 'node:assert/strict'
import { advance, makeZombie, place, strike } from './zombieBrain.ts'
import { CHARGE, ChargeLean, chargePose, chargeWeight, type Arm, type Way } from './charge.ts'

const seeds = [84.7, 95, 101.3, 118.2]
const frames = (each: (time: number, stride: number, lead: 1 | -1, seed: number) => void) => {
  for (const seed of seeds) for (const lead of [1, -1] as const) {
    for (let i = 0; i < 600; i++) each(i / 60, (i / 60 * 1.6) % 1, lead, seed)
  }
}
const angle = (a: Way, b: Way) => Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))
/** Where the hand ends up from the shoulder, in arm lengths. */
const hand = ({ upper, fore }: Arm) => upper.map((v, i) => (v + fore[i]) / 2)

// Finite unit directions, and a trunk that stays inside what a spine can do.
frames((time, stride, lead, seed) => {
  for (const distance of [0, 1, 3, 9]) {
    const p = chargePose(time, stride, distance, lead, seed)
    for (const way of [p.right.upper, p.right.fore, p.left.upper, p.left.fore]) assert.ok(Math.abs(Math.hypot(...way) - 1) < 1e-9)
    assert.ok(Math.abs(p.roll) <= CHARGE.lurch + 0.05 && Math.abs(p.yaw) <= CHARGE.wring + 1e-9)
    assert.ok(p.chin > 0.4 && p.chin < 0.6 && Math.abs(p.loll) < 0.4)
  }
})

// One arm always reaches. At range the other is slung in front and behind, and
// up close it reaches as well.
frames((time, stride, lead, seed) => {
  const far = chargePose(time, stride, 8, lead, seed), near = chargePose(time, stride, 1, lead, seed)
  const [first, second] = lead > 0 ? ['right', 'left'] as const : ['left', 'right'] as const
  for (const p of [far, near]) assert.ok(hand(p[first])[2] > 0.5)
  assert.ok(hand(near[second])[2] > 0.5)
})
for (const lead of [1, -1] as const) {
  const reach = Array.from({ length: 60 }, (_, i) => hand(chargePose(i / 60, i / 60, 8, lead, 95)[lead > 0 ? 'left' : 'right'])[2])
  assert.ok(Math.max(...reach) > 0.4 && Math.min(...reach) < -0.25)
}

// It drops over the leg opposite the reaching arm, once a stride, not evenly.
for (const lead of [1, -1] as const) {
  const rolls = Array.from({ length: 100 }, (_, i) => lead * chargePose(0, i / 100, 5, lead, 95).roll)
  assert.ok(Math.min(...rolls) < -0.1 && Math.max(...rolls) > 0)
  assert.ok(rolls.reduce((a, b) => a + b) < 0)
}

// The stride wraps and the arms never jump between frames, even as it closes in.
for (const seed of seeds) {
  let last = chargePose(0, 0, 5, 1, seed)
  for (let i = 1; i < 600; i++) {
    const t = i / 60, next = chargePose(t, (t * 1.6) % 1, 5 - 4 * (i / 600), 1, seed)
    for (const side of ['right', 'left'] as const) for (const part of ['upper', 'fore'] as const) {
      assert.ok(angle(last[side][part], next[side][part]) < 0.45, `${side} ${part} at ${t}`)
    }
    last = next
  }
}

// On within a quarter of a second, off just as fast, at any frame rate.
for (const dt of [1 / 144, 1 / 30, 0.075]) {
  let w = 0
  for (let t = 0; t < 0.25; t += dt) w = chargeWeight(w, true, dt)
  assert.ok(w > 0.85 && w <= 1)
  for (let t = 0; t < 0.5; t += dt) w = chargeWeight(w, false, dt)
  assert.equal(w, 0)
}
assert.equal(chargeWeight(0.5, true, 0), 0.5)
// A runner facing away must turn before throwing its weight forward.
// Drive the lean with the same speed ramp and braking as a real hit.
for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.075]) {
  const walker = makeZombie(10), lean = new ChargeLean()
  const viewer = { x: 0, z: 0, fx: 0, fz: -1 }
  place(walker, 0, -6, Math.PI, 'shamble')
  walker.mode = 'sprint'
  walker.timer = 4
  const step = () => {
    advance(walker, viewer, [], dt)
    const last = lean.pitch
    lean.update(walker.mode === 'sprint', walker.speed, dt)
    assert.ok(Math.abs(lean.pitch - last) < 3 * dt)
    assert.ok(Math.abs(lean.neck) < 0.08)
  }
  let peak = 0, lag = 0
  for (let t = 0; t < 1.3; t += dt) {
    step()
    if (t < 0.3) assert.equal(lean.pitch, 0)
    peak = Math.max(peak, lean.pitch)
    lag = Math.min(lag, lean.neck)
  }
  assert.ok(peak > 0.22 && peak < 0.245 && lag < -0.02)
  assert.equal(lean.pitch, 0.22)
  strike(walker, 'torso', 0, -1)
  step()
  assert.ok(lean.pitch > 0 && lean.pitch < 0.22 && lean.neck > 0)
  for (let t = dt; t < 0.25; t += dt) step()
  assert.ok(Math.abs(lean.pitch) < 0.02)
}

// Splitting a frame leaves the same pitch and neck lag. A reused body
// must not carry either into its new walk, even mid-charge.
const whole = new ChargeLean(), split = new ChargeLean()
whole.update(true, 3, 0.075)
for (let i = 0; i < 9; i++) split.update(true, 3, 1 / 120)
split.update(false, 0, 0)
assert.ok(Math.abs(whole.pitch - split.pitch) < 1e-9)
assert.ok(Math.abs(whole.neck - split.neck) < 1e-9)
split.reset()
assert.ok(split.pitch === 0 && split.neck === 0)
console.log('Bodycam zombie charge tests passed')
