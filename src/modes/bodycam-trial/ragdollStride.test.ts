import assert from 'node:assert/strict'
import { HALL, advance, makeZombie, place, strike, type Zombie } from './zombieBrain.ts'
import { strideSample } from './ragdollStride.ts'

const viewer = { x: 0, z: 0, fx: 0, fz: -1 }

// Only an uninterrupted stride may supply the ragdoll's starting velocities.
for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.075]) {
  const runner = makeZombie(25)
  function step(others: Zombie[] = [], elapsed = dt) {
    const previous = { x: runner.x, z: runner.z }
    advance(runner, viewer, others, elapsed)
    return strideSample(runner, previous, elapsed, true, 0)
  }
  place(runner, 0, -6, 0, 'shamble')
  const first = { x: runner.x, z: runner.z }
  advance(runner, viewer, [], dt)
  assert.equal(strideSample(runner, first, dt, false, 0), 'after')
  assert.equal(strideSample(runner, first, dt, true, 0.2), 'after')
  assert.equal(step(), 'before')
  runner.mode = 'sprint'
  runner.timer = 2
  for (let t = 0; t < 0.5; t += dt) advance(runner, viewer, [], dt)
  assert.equal(step(), 'before')
  assert.ok(runner.speed > 2.5)
  assert.equal(step([], 0), 'hold')

  // A nearby body forces a lateral correction even mid-sprint.
  const blocker = makeZombie(19)
  place(blocker, runner.x + 0.1, runner.z, 0, 'lurk')
  assert.equal(step([blocker]), 'after')
  assert.equal(step(), 'before')
  runner.x = HALL.x
  runner.heading = Math.PI / 2
  assert.equal(step(), 'after')
  assert.equal(runner.x, HALL.x)

  strike(runner, 'torso', 0, -1)
  assert.equal(step(), 'after')
  strike(runner, 'head', 0, -1)
  assert.equal(step(), 'after')
  assert.equal(strideSample(blocker, blocker, dt, true, 0), 'after')
}
