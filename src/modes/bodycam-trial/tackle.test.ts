import assert from 'node:assert/strict'
import { TACKLE, advanceReels, makeTackleWatch, reel, reelPose, stagger, type Reel, type Tackle } from './tackle.ts'
import { ZOMBIE, advance, makeZombie, place } from './zombieBrain.ts'

/** A real zombie, sent at the wearer at a run, as modules/zombies.ts drives it. */
function charge(dt: number, retreat = 0, from = 4, seconds = 3) {
  const mind = makeZombie(101), wearer = { x: 0, z: 0 }
  place(mind, 0, -from, 0, 'shamble')
  mind.mode = 'sprint'
  mind.timer = 9
  const runner = { root: { position: mind, visible: true }, alive: true }
  const watch = makeTackleWatch()
  const hits: (Tackle & { gap: number })[] = []
  let reels: Reel[] = [], claws = 0
  for (let t = 0; t < seconds; t += dt) {
    const moved = advanceReels(reels, dt)
    reels = moved.reels
    wearer.x += moved.x
    wearer.z = Math.min(4, wearer.z + moved.z + retreat * dt)
    if (advance(mind, { ...wearer, fx: 0, fz: -1 }, [], dt)) claws++
    const hit = watch(dt, wearer, [runner], false)
    if (!hit) continue
    hits.push({ ...hit, gap: Math.hypot(mind.x - wearer.x, mind.z - wearer.z) })
    reels = [...reels, { ...hit, age: 0 }]
  }
  return { hits, wearer, claws, gap: Math.hypot(mind.x - wearer.x, mind.z - wearer.z) }
}

for (const dt of [1 / 144, 1 / 60, 1 / 30, 1 / 20, 0.075]) {
  // One charge is one hit, however long it then stands there clawing.
  const { hits, wearer, claws, gap } = charge(dt)
  assert.equal(hits.length, 1, `${dt}`)
  assert.ok(hits[0].force > 0.6 && hits[0].force <= 1, `${dt} ${hits[0].force}`)
  assert.ok(hits[0].z > 0.95) // away from it
  // Driven back a step, and still within reach of the hands that follow.
  const pushed = Math.hypot(wearer.x, wearer.z)
  assert.ok(Math.abs(pushed - TACKLE.shove * hits[0].force) < 1e-6)
  assert.ok(gap < ZOMBIE.touch && claws > 0, `${dt} ${gap}`)

  // Walking backwards softens it. A flat-out run leaves nothing to feel.
  const softer = charge(dt, 1.85, 2, 1.5).hits
  assert.ok(softer.length === 1 && softer[0].force < 0.7 * hits[0].force)
  assert.equal(charge(dt, 3.6, 1.6, 0.9).hits.length, 0)
}

/** Straight-line stand-in, for what the brain never does on cue. */
function run(speed: number, wearerSpeed = 0, o: { alive?: boolean; visible?: boolean; down?: boolean; x?: number } = {}) {
  const dt = 1 / 60, at = { x: o.x ?? 0, z: -3 }, wearer = { x: 0, z: 0 }, watch = makeTackleWatch()
  const runner = { root: { position: at, visible: o.visible ?? true }, alive: o.alive ?? true }
  for (let t = 0; t < 4 && at.z < wearer.z - 0.72; t += dt) {
    at.z += speed * dt
    wearer.z -= wearerSpeed * dt
    const hit = watch(dt, wearer, [runner], o.down ?? false)
    if (hit) return hit
  }
  return null
}
assert.ok(run(3.7))
assert.equal(run(0.9), null) // a shamble
assert.equal(run(0, 3.6), null) // the wearer running at one that stands still
assert.ok(run(3.2, 1.85)!.force > run(3.2)!.force) // running at each other
assert.equal(run(3.7, 0, { alive: false }), null)
assert.equal(run(3.7, 0, { visible: false }), null)
assert.equal(run(3.7, 0, { down: true }), null)
assert.equal(run(3.7, 0, { x: 0.3 })!.side, -run(3.7, 0, { x: -0.3 })!.side)

// Reused at the far end of the hall, or paused, is not a charge.
const watch = makeTackleWatch(), body = { root: { position: { x: 0, z: -6 }, visible: true }, alive: true }
watch(1 / 60, { x: 0, z: 0 }, [body], false)
body.root.position.z = -0.9
assert.equal(watch(1 / 60, { x: 0, z: 0 }, [body], false), null)
assert.equal(watch(0, { x: 0, z: 0 }, [body], false), null)

// Thrown at once, folds back past upright, and comes to rest without a step.
const curve = Array.from({ length: 951 }, (_, i) => reel(i / 1000))
const top = Math.max(...curve), low = Math.min(...curve)
assert.ok(top > 0.98 && top <= 1 && curve.indexOf(top) < 100)
assert.ok(low < -0.2 && low > -0.45 && curve.indexOf(low) > 250)
for (let i = 1; i < curve.length; i++) assert.ok(Math.abs(curve[i] - curve[i - 1]) < 0.03)
assert.ok(stagger(0) === 0 && stagger(TACKLE.steps) === 1 && stagger(9) === 1)

const hit = (x: number, z: number, age = 0.08, side: 1 | -1 = 1): Reel[] => [{ x, z, force: 1, side, age }]
assert.ok(reel(advanceReels(hit(0, 1, 0), 0.075).reels[0].age) > 0.9) // even on one long frame
assert.equal(advanceReels(hit(0, 1), TACKLE.life).reels.length, 0)

// From the front the lens goes up, from behind down, and from a flank it leans over.
assert.ok(reelPose(hit(0, 1), 0, false).pitch > 0.12)
assert.ok(reelPose(hit(0, 1), Math.PI, false).pitch < -0.12)
assert.ok(reelPose(hit(1, 0), 0, false).roll < -0.08 && reelPose(hit(-1, 0), 0, false).roll > 0.08)
for (let yaw = 0; yaw < 6.3; yaw += 0.3) {
  for (let age = 0; age < TACKLE.life; age += 0.01) {
    const pose = reelPose(hit(0.6, -0.8, age), yaw, false), still = reelPose(hit(0.6, -0.8, age), yaw, true)
    assert.ok(Math.hypot(pose.pitch, pose.yaw, pose.roll) < 0.3 && Math.abs(pose.up) <= TACKLE.sink + 1e-9)
    assert.ok(Math.hypot(still.pitch, still.yaw, still.roll) < 0.05) // reduced motion
  }
}
console.log('tackle: ok')
