import assert from 'node:assert/strict'
import { Stance, STANCE, type StanceIn } from './stance.ts'

const none: StanceIn = { crouchEdge: false, crouchHeld: false, proneEdge: false, jumpEdge: false, sprinting: false }
const press = { ...none, crouchEdge: true, crouchHeld: true }
const hold = { ...none, crouchHeld: true }

// tap crouch: down at once, back up on the next tap (when it's let go)
{
  const s = new Stance()
  assert.equal(s.step(0.016, press).pose, 'crouch')
  assert.equal(s.step(0.1, none).pose, 'crouch')
  assert.equal(s.step(0.016, press).pose, 'crouch', 'still crouched while the second tap is held')
  assert.equal(s.step(0.1, none).pose, 'stand')
}
// hold crouch: prone, whether you start standing or crouched; crouch again gets up to a crouch
{
  const s = new Stance()
  s.step(0.016, press)
  s.step(STANCE.holdProne * 0.6, hold)
  assert.equal(s.pose, 'crouch')
  s.step(STANCE.holdProne * 0.6, hold)
  assert.equal(s.pose, 'prone')
  assert.equal(s.step(0.1, none).pose, 'prone', 'letting go after going prone keeps you down')
  assert.equal(s.step(0.016, press).pose, 'crouch')
  s.step(0.1, none)
  s.step(0.016, press)
  s.step(STANCE.holdProne + 0.01, hold)
  assert.equal(s.pose, 'prone', 'from a crouch too')
}
// the prone key and jump
{
  const s = new Stance()
  assert.equal(s.step(0.016, { ...none, proneEdge: true }).pose, 'prone')
  const o = s.step(0.016, { ...none, jumpEdge: true })
  assert.equal(o.pose, 'crouch')
  assert.ok(o.ateJump, 'the jump is spent getting up')
  s.step(0.016, { ...none, proneEdge: true })
  assert.equal(s.step(0.016, { ...none, proneEdge: true }).pose, 'stand')
  assert.ok(!s.step(0.016, { ...none, jumpEdge: true }).ateJump, 'standing jumps are left alone')
}
// slide: crouch at a run; the held run doesn't stand you back up until it's let go and pressed again
{
  const s = new Stance()
  const run = { ...none, sprinting: true }
  const o = s.step(0.016, { ...run, crouchEdge: true, crouchHeld: true })
  assert.ok(o.slide)
  assert.equal(o.pose, 'crouch')
  s.step(STANCE.holdProne * 2, { ...run, crouchHeld: true })
  assert.equal(s.pose, 'crouch', 'a held slide press never turns into prone')
  s.step(0.016, none)
  assert.equal(s.step(0.016, run).pose, 'stand', 'running again gets you up')
  assert.ok(!s.step(0.016, run).slide)
}
// jumping out of a slide stands you up and lets the jump through
{
  const s = new Stance()
  const run = { ...none, sprinting: true }
  s.step(0.016, { ...run, crouchEdge: true, crouchHeld: true })
  const o = s.step(0.016, { ...run, jumpEdge: true })
  assert.equal(o.pose, 'stand')
  assert.ok(!o.ateJump)
}
// running from prone stands you up
{
  const s = new Stance()
  s.set('prone')
  assert.equal(s.step(0.016, { ...none, sprinting: true }).pose, 'stand')
}
console.log('stance ok')
