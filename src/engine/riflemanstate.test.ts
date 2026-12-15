import assert from 'node:assert/strict'
import { RiflemanStates, RIFLEMAN, RIFLEMAN_CLIPS, transitionFor, type RiflemanIn } from './riflemanstate.ts'

const D = { JumpStart: 0.6, JumpLand: 0.5, StandToCrouch: 0.8, CrouchToProne: 1.2, ProneToStand: 1.4, StandToProne: 1.1 }
const still: RiflemanIn = { speed: 0, grounded: true, jumped: false, landed: false, crouching: false, proning: false, sliding: false, sprinting: false, climbing: false }
const run = (m: RiflemanStates, i: RiflemanIn, secs: number) => { let o = m.step(0.016, i); for (let t = 0.016; t < secs; t += 0.016) o = m.step(0.016, i); return o }

// 14 clips, the names the glb carries
assert.equal(Object.keys(RIFLEMAN_CLIPS).length, 14)
assert.equal(RIFLEMAN_CLIPS.StandToProne, 'Stand_To_Prone')

// idle -> walk -> run (Fogline's 3 m/s walk) -> sprint, rates matched to the ground speed
{
  const m = new RiflemanStates(D)
  assert.equal(m.step(0.016, still).state, 'Idle')
  const w = m.step(0.016, { ...still, speed: 1.2 })
  assert.equal(w.state, 'Walk'); assert.ok(w.changed)
  assert.ok(Math.abs(w.rate - 1.2 / 0.957) < 1e-6)
  assert.equal(m.step(0.016, { ...still, speed: 3.0 }).state, 'Sprint', "Fogline's walk (3 m/s) uses the run clip")
  const s = m.step(0.016, { ...still, speed: 5.6, sprinting: true })
  assert.equal(s.state, 'Sprint'); assert.ok(Math.abs(s.rate - 5.6 / 6.18) < 1e-6)
  assert.equal(m.step(0.016, { ...still, speed: 2.3 }).state, 'Sprint', 'hysteresis keeps the run just under the line')
  assert.equal(m.rateFor('Sprint', 3.3), RIFLEMAN.jogRate, 'the jog is never a slow-motion sprint')
  assert.equal(m.step(0.016, still).state, 'Idle')
  assert.equal(m.rateFor('Walk', 9), RIFLEMAN.maxRate)
  assert.equal(m.rateFor('Sprint', 0.5), RIFLEMAN.minRate)
  assert.ok(Math.abs(m.rateFor('ProneCrawl', 0.9) - 0.9 / 0.352) < 0.02 || m.rateFor('ProneCrawl', 0.9) === RIFLEMAN.maxCrawlRate)
}
// posture: stand -> crouch plays the transition, then Crouch_Idle; crouch walk; prone via Crouch_To_Prone; back up
{
  const m = new RiflemanStates(D)
  m.step(0.016, still)
  assert.equal(m.step(0.016, { ...still, crouching: true }).state, 'StandToCrouch')
  assert.equal(run(m, { ...still, crouching: true }, 0.5).state, 'StandToCrouch')
  assert.equal(run(m, { ...still, crouching: true }, 0.5).state, 'CrouchIdle')
  assert.equal(m.step(0.016, { ...still, crouching: true, speed: 1.8 }).state, 'CrouchWalk')
  m.step(0.016, { ...still, crouching: true })
  assert.equal(m.step(0.016, { ...still, crouching: true, proning: true }).state, 'CrouchToProne')
  assert.equal(run(m, { ...still, crouching: true, proning: true }, 1.4).state, 'ProneIdle')
  assert.equal(m.step(0.016, { ...still, crouching: true, proning: true, speed: 0.9 }).state, 'ProneCrawl')
  assert.equal(m.step(0.016, still).state, 'ProneToStand')
  assert.equal(run(m, still, 1.5).state, 'Idle')
  // standing straight down to prone: the direct drop
  assert.equal(m.step(0.016, { ...still, crouching: true, proning: true }).state, 'StandToProne')
  // crouch to stand has no clip: a cross-fade
  assert.equal(transitionFor('crouch', 'stand'), null)
  assert.equal(transitionFor('prone', 'crouch'), 'ProneToStand')
}
// moving while the posture changes: no in-place transition (the feet would slide)
{
  const m = new RiflemanStates(D)
  m.step(0.016, { ...still, speed: 3 })
  assert.equal(m.step(0.016, { ...still, speed: 1.8, crouching: true }).state, 'CrouchWalk')
}
// a transition clip missing from an older glb: plain cross-fade
{
  const m = new RiflemanStates({})
  m.step(0.016, still)
  assert.equal(m.step(0.016, { ...still, crouching: true }).state, 'CrouchIdle')
}
// jump: start, air, land, back to the legs
{
  const m = new RiflemanStates(D)
  m.step(0.016, still)
  assert.equal(m.step(0.016, { ...still, jumped: true, grounded: false }).state, 'JumpStart')
  assert.equal(run(m, { ...still, grounded: false }, 0.5).state, 'JumpAir')
  assert.equal(m.step(0.016, { ...still, landed: true }).state, 'JumpLand')
  assert.equal(run(m, still, 0.6).state, 'Idle')
  // walking off a ledge: falls after a moment
  assert.equal(run(m, { ...still, grounded: false }, 0.4).state, 'JumpAir')
  // climbing a ladder: idle
  assert.equal(m.step(0.016, { ...still, grounded: false, climbing: true }).state, 'Idle')
}
console.log('riflemanstate tests ok')
