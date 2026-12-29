import assert from 'node:assert/strict'
import { reloadCues } from './foley.ts'
import { RELOAD, reloadEvents } from './weaponAnim.ts'
import { BEAT, reloadBody, type BodyPose } from './reloadBody.ts'

const TIME = 1.25
const at = (t: number, ammo = 5, reduced = false, reloadTime = TIME, viewmodel = true) =>
  reloadBody({ ammo, reloadTime, reloadRemaining: (1 - t) * reloadTime }, reduced, viewmodel)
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

// The fallback pistol still feeds the magazine at the same time whether
// empty or partially loaded. Only an empty pistol runs the slide.
const fallback = (t: number) => at(t, 0, false, TIME, false)
for (let t = 0; t <= BEAT.slide; t += 0.01) assert.deepEqual(fallback(t), at(t, 5))
assert.ok(Math.abs(fallback(BEAT.slide + 0.045 / TIME).roll - at(BEAT.slide + 0.045 / TIME).roll) > 0.01)
for (const [beat, cue] of [[BEAT.catch, 'release'], [BEAT.seat, 'seat'], [BEAT.slide, 'slide']] as const) {
  assert.deepEqual(reloadCues(beat - 0.005, beat + 0.005, true, false), [cue])
}

// Empty viewmodel: hear each action on the same frame as the hand event.
// Crossing the old beats later must not trigger a second sound.
for (const [beat, event, cue] of [
  [RELOAD.release, 'release', 'release'], [RELOAD.seat, 'seat', 'seat'], [RELOAD.rack, 'rack', 'slide'],
] as const) {
  assert.deepEqual(reloadEvents(beat - 0.001, beat, true), [event])
  assert.deepEqual(reloadCues(beat - 0.001, beat, true), [cue])
  assert.deepEqual(reloadCues(beat, beat + 0.001, true), [])
}
assert.deepEqual(reloadCues(RELOAD.seat, 1, true), ['slide'])

// Compare against the same underlying reach, without that beat's impulse.
for (const duration of [TIME, 2]) {
  const delta = (beat: number, part: keyof BodyPose) => {
    const t = beat + 0.036 / duration
    return at(t, 0, false, duration)[part] - at(t, 5, false, duration)[part]
  }
  assert.ok(delta(RELOAD.release, 'roll') > 0.007)
  assert.ok(delta(RELOAD.seat, 'up') > 0.008)
  assert.ok(delta(RELOAD.rack, 'forward') < -0.005)
}

// The body works at the reload's pace, but a knock lasts as long as it lasts.
assert.ok(Math.abs(at(0.4, 5, false, 2.5).yaw - at(0.4).yaw) < 0.01)

// Reduced motion keeps a trace of it.
for (let t = 0.05; t < 1; t += 0.05) assert.ok(largest(at(t, 0, true)) <= 0.17 * largest(at(t, 0)))

console.log('bodycam trial reload body tests passed')
