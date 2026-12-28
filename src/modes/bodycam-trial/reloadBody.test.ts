import assert from 'node:assert/strict'
import { reloadCues } from './foley.ts'
import { BEAT, reloadBody, type BodyPose } from './reloadBody.ts'

const TIME = 1.25
const at = (t: number, ammo = 5, reduced = false, reloadTime = TIME) =>
  reloadBody({ ammo, reloadTime, reloadRemaining: (1 - t) * reloadTime }, reduced)
const parts = ['side', 'up', 'forward', 'pitch', 'yaw', 'roll'] as const
const largest = (p: BodyPose) => Math.max(...parts.map(k => Math.abs(p[k])))

// Nothing outside a reload, and nothing left over at either end of one.
assert.equal(largest(reloadBody({ ammo: 5, reloadTime: TIME, reloadRemaining: 0 }, false)), 0)
for (const ammo of [0, 5]) {
  assert.ok(largest(at(0, ammo)) < 1e-12)
  assert.ok(largest(at(0.004, ammo)) < 1e-3)
  assert.ok(largest(at(0.9999, ammo)) < 1e-4)
}

// No jump the eye could catch, dry or not. Fine enough to see through a knock.
for (const ammo of [0, 5]) {
  let last = at(0, ammo)
  for (let i = 1; i <= 2500; i++) {
    const now = at(Math.min(i / 2500, 0.99999), ammo)
    for (const k of parts) {
      assert.ok(Number.isFinite(now[k]))
      assert.ok(Math.abs(now[k] - last[k]) < 0.0012, `${k} jumps at ${i / 2500}`)
    }
    last = now
  }
}

// Reaching for the belt drops the chest, turns it and leans it to that side.
const reach = at(0.36)
assert.ok(reach.pitch < -0.06 && reach.yaw > 0.03 && reach.roll > 0.05)
assert.ok(reach.up < -0.02 && reach.side < -0.01)
// It never swings far enough to lose what is ahead.
for (let t = 0; t < 1; t += 0.002) {
  const p = at(t, 0)
  assert.ok(Math.abs(p.pitch) < 0.12 && Math.abs(p.yaw) < 0.08 && Math.abs(p.roll) < 0.12)
  assert.ok(Math.hypot(p.side, p.up, p.forward) < 0.06)
}

// The magazine going home kicks the view up from where it was heading.
const before = at(BEAT.seat), seated = at(BEAT.seat + 0.045 / TIME)
assert.ok(seated.pitch - before.pitch > 0.02)

// Only a dry pistol runs its slide, and only after the magazine is in.
for (let t = 0; t <= BEAT.slide; t += 0.01) assert.deepEqual(at(t, 0), at(t, 5))
assert.ok(Math.abs(at(BEAT.slide + 0.045 / TIME, 0).roll - at(BEAT.slide + 0.045 / TIME, 5).roll) > 0.01)

// Each knock lands with its sound.
for (const [beat, cue] of [[BEAT.catch, 'release'], [BEAT.seat, 'seat'], [BEAT.slide, 'slide']] as const) {
  assert.deepEqual(reloadCues(beat - 0.005, beat + 0.005, true), [cue])
}

// The body works at the reload's pace, but a knock lasts as long as it lasts.
assert.ok(Math.abs(at(0.4, 5, false, 2.5).yaw - at(0.4).yaw) < 0.01)

// Reduced motion keeps a trace of it.
for (let t = 0.05; t < 1; t += 0.05) assert.ok(largest(at(t, 0, true)) <= 0.17 * largest(at(t, 0)))

console.log('bodycam trial reload body tests passed')
