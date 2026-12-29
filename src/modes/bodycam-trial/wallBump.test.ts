import assert from 'node:assert/strict'
import { confine, FOOTPRINT } from './asylum.ts'
import { BUMP, advanceJolts, joltPose, makeWallWatch, rock, wallThud, type Bump, type Jolt } from './wallBump.ts'

/** The host's own movement (controls.ts), then the hall's limits. */
function walk(seconds: number, dt: number, want: (t: number) => { x: number; z: number }, from = { x: 0, z: 0 }) {
  const position = { ...from }, velocity = { x: 0, z: 0 }, watch = makeWallWatch()
  const bumps: (Bump & { t: number })[] = []
  for (let t = dt; t <= seconds; t += dt) {
    const k = 1 - Math.exp(-13 * dt), { x, z } = want(t)
    velocity.x += (x - velocity.x) * k
    velocity.z += (z - velocity.z) * k
    position.x += velocity.x * dt
    position.z += velocity.z * dt
    confine(position, velocity)
    const bump = watch(dt, velocity, false)
    if (bump) bumps.push({ ...bump, t })
  }
  return { bumps, position }
}

for (const dt of [1 / 144, 1 / 60, 1 / 20, 0.075]) {
  // Run the length of the hall and lean on the doors: one hit, as hard as they come.
  const far = walk(6, dt, () => ({ x: 0, z: -3.6 }))
  assert.equal(far.position.z, FOOTPRINT.far)
  assert.equal(far.bumps.length, 1, `${dt}`)
  assert.equal(far.bumps[0].x, 0)
  assert.equal(far.bumps[0].z, -1)
  assert.ok(far.bumps[0].force > 0.97)

  // Walking into it is a nudge. Stopping short, or turning back, is nothing.
  const near = walk(6, dt, () => ({ x: 1.85, z: 0 }))
  assert.equal(near.bumps.length, 1)
  assert.ok(near.bumps[0].x === 1 && near.bumps[0].force > 0.2 && near.bumps[0].force < 0.5)
  assert.equal(walk(3, dt, t => ({ x: 0, z: t < 1 ? -3.6 : 0 })).bumps.length, 0)
  assert.equal(walk(3, dt, t => ({ x: 0, z: Math.floor(t) % 2 ? 3.6 : -3.6 })).bumps.length, 0)

  // Glancing along a wall never thuds, however long it lasts.
  assert.equal(walk(1.8, dt, () => ({ x: 0.9, z: -3.4 }), { x: 1.5, z: 4 }).bumps.length, 0)
  // Drumming on the keys beside a wall is held to a human pace.
  const drummed = walk(4, dt, t => ({ x: Math.floor(t * 8) % 2 ? -3.6 : 3.6, z: 0 }), { x: FOOTPRINT.x, z: 0 }).bumps
  for (let i = 1; i < drummed.length; i++) assert.ok(drummed[i].t - drummed[i - 1].t >= BUMP.rest - 1e-6)
}

// Into a corner is one hit, between the two walls.
const corner = makeWallWatch()
corner(0.016, { x: 2, z: -2 }, false)
const both = corner(0.016, { x: 0, z: 0 }, false)!
assert.ok(Math.abs(both.x - Math.SQRT1_2) < 1e-9 && Math.abs(both.z + Math.SQRT1_2) < 1e-9)

// Being pulled down also stops the wearer dead, and isn't a wall.
const pulled = makeWallWatch()
pulled(0.016, { x: 0, z: -3.6 }, false)
assert.equal(pulled(0.016, { x: 0, z: 0 }, true), null)
assert.equal(pulled(0.016, { x: 0, z: 0 }, false), null)
// A paused frame neither hits nor forgets the run-up.
const paused = makeWallWatch()
paused(0.016, { x: 0, z: -3.6 }, false)
assert.equal(paused(0, { x: 0, z: 0 }, false), null)
assert.ok(paused(0.016, { x: 0, z: 0 }, false))

// In, back past rest, and home without a step.
assert.equal(rock(0), 0)
const curve = Array.from({ length: 551 }, (_, i) => rock(i / 1000))
assert.ok(Math.max(...curve) > 0.98 && Math.max(...curve) <= 1)
const rebound = Math.min(...curve)
assert.ok(rebound < -0.15 && rebound > -0.5)
assert.ok(curve.indexOf(Math.max(...curve)) < 60 && curve.indexOf(rebound) > 100)
for (let i = 1; i < curve.length; i++) assert.ok(Math.abs(curve[i] - curve[i - 1]) < 0.05)

const hit = (x: number, z: number, age = 0.04): Jolt[] => [{ x, z, force: 1, age }]
// The first frame shows it, however long that frame was.
assert.ok(rock(advanceJolts(hit(0, -1, 0), 0.075)[0].age) > 0.98)
assert.equal(advanceJolts(hit(0, -1), BUMP.life).length, 0)

// Facing the wall folds the chest forward. Backing into it throws the lens up.
assert.ok(joltPose(hit(0, -1), 0, false).pitch < -0.05)
assert.ok(joltPose(hit(0, 1), 0, false).pitch > 0.05)
// A right shoulder leans and turns right. The same wall seen the other way round is the left.
const right = joltPose(hit(1, 0), 0, false), left = joltPose(hit(1, 0), Math.PI, false)
assert.ok(right.roll < -0.05 && right.yaw < -0.02 && left.roll > 0.05 && left.yaw > 0.02)
assert.ok(right.x > 0.04 && left.x > 0.04) // but always into the wall
for (let yaw = 0; yaw < 6.3; yaw += 0.3) {
  for (let age = 0; age < BUMP.life; age += 0.01) {
    const pose = joltPose(hit(0.6, -0.8, age), yaw, false), still = joltPose(hit(0.6, -0.8, age), yaw, true)
    assert.ok(Math.hypot(pose.x, pose.z) <= BUMP.travel + 1e-9)
    assert.ok(Math.hypot(pose.pitch, pose.yaw, pose.roll) < 0.17)
    assert.ok(Math.hypot(still.pitch, still.yaw, still.roll) < 0.03) // reduced motion
  }
}

for (const sr of [44100, 48000]) {
  const thud = wallThud(sr, 7)
  assert.ok(thud.every(Number.isFinite))
  const peak = thud.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
  assert.ok(Math.abs(peak - 0.85) < 1e-6 && Math.abs(thud[thud.length - 1]) < 1e-3)
  const energy = (from: number, to: number) => thud.slice(from * sr, to * sr).reduce((s, v) => s + v * v, 0)
  assert.ok(energy(0, 0.1) > 8 * energy(0.1, 0.42)) // a blow, not a rumble
}
assert.ok(wallThud(8000, 1).some((v, i) => v !== wallThud(8000, 2)[i])) // no two alike
console.log('wall bump: ok')
