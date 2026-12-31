import assert from 'node:assert/strict'
import { GAZE, follow, interest, makeGaze, type Gaze } from './gaze.ts'
import type { Mode } from './zombieBrain.ts'

const run = (g: Gaze, mode: Mode, yaw: number, pitch: number, seconds: number, dt = 1 / 60) => {
  for (let t = 0; t < seconds; t += dt) g = follow(g, mode, yaw, pitch, dt)
  return g
}

// Only a zombie that is up and coming for the player stares. The charge, the
// swipes, a sleeper and a body keep the heads they already have.
for (const mode of ['shamble', 'freeze'] as Mode[]) assert.equal(interest(mode, 0), GAZE.most)
for (const mode of ['waiting', 'lurk', 'sprint', 'claw', 'dead'] as Mode[]) assert.equal(interest(mode, 0), 0)
assert.ok(interest('stagger', 0) < interest('shamble', 0) / 2, 'a hit breaks the stare')
assert.equal(interest('shamble', Math.PI), 0, 'it cannot see behind itself')

// It finds the player at any frame rate, and stays within a neck's reach.
for (const dt of [1 / 144, 1 / 30, 0.075]) {
  const g = run(makeGaze(), 'shamble', 0.6, -0.1, 1.5, dt)
  assert.ok(Math.abs(g.yaw - 0.6) < GAZE.slack && Math.abs(g.pitch + 0.1) < GAZE.slack)
  assert.ok(g.weight > 0.98 * GAZE.most)
  const far = run(g, 'shamble', 1.6, 1.4, 1.5, dt)
  assert.ok(far.yaw <= GAZE.yaw && far.pitch <= GAZE.up)
  assert.ok(run(g, 'shamble', 0, -1.4, 1.5, dt).pitch >= -GAZE.down)
}

// The stare fades in rather than snapping, and is gone soon after a charge starts.
let g = follow(makeGaze(), 'shamble', 0.6, 0, 1 / 60)
assert.ok(g.weight < 0.1)
g = run(g, 'shamble', 0.6, 0, 1.5)
assert.ok(run(g, 'sprint', 0.6, 0, 0.5).weight < 0.02)

// A small sway leaves the head hanging. A real move is caught in a snap.
const still = follow(g, 'shamble', g.yaw + 0.8 * GAZE.slack, g.pitch, 1 / 60)
assert.equal(still.yaw, g.yaw)
const caught = run(g, 'shamble', -0.4, 0, 0.3)
assert.ok(Math.abs(caught.yaw + 0.4) < 0.03)

// A paused frame changes nothing.
assert.equal(follow(g, 'shamble', -1, 0, 0), g)
