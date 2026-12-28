import assert from 'node:assert/strict'
import { zombieStep } from './zombieSteps.ts'

const walk = 'Zombie_Walk_Fwd_Loop', sprint = 'Sprint_Loop'
const left = { foot: 'foot_l', cue: 'step' }, right = { foot: 'foot_r', cue: 'drag' }

for (const [clip, duration] of [[walk, 4 / 3], [sprint, 2 / 3]] as const) {
  // Start mid-stride, as the mixer does. A slow frame can straddle a plant.
  for (const hz of [14, 30, 60, 120]) {
    let time = 0.23 * duration
    const heard = []
    for (let i = 0; i < hz * 4; i++) {
      const next = (time + 1 / hz) % duration
      const step = zombieStep(clip, time, next, duration, 1)
      if (step) heard.push(step)
      time = next
    }
    const pair = clip === walk ? [right, left] : [{ foot: 'foot_r', cue: 'run' }, { foot: 'foot_l', cue: 'run' }]
    assert.deepEqual(heard, Array(clip === walk ? 3 : 6).fill(pair).flat())
  }
}

// Landing on the marker counts once. Pauses, claw swipes, and the first
// faint movement of a cross-fade are quiet.
assert.deepEqual(zombieStep(walk, 0.49, 0.5, 1, 1), right)
assert.equal(zombieStep(walk, 0.5, 0.51, 1, 1), null)
assert.deepEqual(zombieStep(walk, 0.99, 0, 1, 1), left)
assert.equal(zombieStep(walk, 0, 0, 1, 1), null)
assert.equal(zombieStep(sprint, 0.98, 0.1, 1, 0.2), null)
for (const clip of ['Zombie_Idle_Loop', 'Zombie_Scratch']) {
  assert.equal(zombieStep(clip, 0.97, 0.02, 1, 1), null)
}
