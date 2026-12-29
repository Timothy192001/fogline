import assert from 'node:assert/strict'
import { Director, hidden } from './zombieDirector.ts'
import { BODY, TRUNK } from './zombieHit.ts'
import { flinchPose } from './zombiePose.ts'
import { buckle, guideKnees } from './zombieRagdoll.ts'
import {
  HALL, ZOMBIE, advance, firstHit, hearShot, makeZombie, place, rayCapsule, sighting, spawnPoint, strike, swipeArc,
  type Capsule, type Mode, type Viewer, type Zombie,
} from './zombieBrain.ts'

const viewer: Viewer = { x: 0, z: 0, fx: 0, fz: -1 }
const run = (o: Zombie, seconds: number, dt = 1 / 60, each?: () => void, others: Zombie[] = []) => {
  for (let t = 0; t < seconds; t += dt) { advance(o, viewer, others, dt); each?.() }
}

// Every seed gets to the player. As a group they use every gait on the way.
const modes = new Set<Mode>()
for (const dt of [1 / 144, 1 / 30, 0.075]) {
  for (let seed = 1; seed <= 40; seed++) {
    const o = makeZombie(seed)
    place(o, 0.8, -7, 0, 'shamble')
    let top = 0
    run(o, 40, dt, () => {
      modes.add(o.mode)
      top = Math.max(top, o.speed)
      assert.ok(Math.abs(o.x) <= HALL.x && o.z >= HALL.far && o.z <= HALL.near)
      assert.ok(sighting(o, viewer).distance > 0.55, 'never inside the camera')
    })
    assert.equal(o.mode, 'claw', `seed ${seed} at ${dt}`)
    assert.ok(top <= ZOMBIE.sprint * 1.2 + 1e-9)
  }
}
assert.deepEqual([...modes].sort(), ['claw', 'freeze', 'shamble', 'sprint'])

// A charge from a standstill with the player behind either shoulder.
// Turn the short way despite the weave, then drive out of the pivot.
for (const dt of [1 / 144, 1 / 30, 0.075]) {
  for (const side of [-1, 1]) {
    const o = makeZombie(10)
    place(o, 0, -2.6, side * (Math.PI - 0.02), 'shamble')
    o.mode = 'sprint'
    o.timer = 2
    let peak = 0
    for (let t = 0; t < 1.5 && sighting(o, viewer).distance >= ZOMBIE.reach; t += dt) {
      const heading = o.heading
      advance(o, viewer, [], dt)
      if (Math.abs(heading) > Math.PI / 2) {
        assert.ok(side * (heading - o.heading) > 0)
        assert.ok(side * o.turnLead < 0)
      }
      assert.ok(Math.abs(o.turnLead) <= 0.68)
      assert.ok(sighting(o, viewer).distance <= 2.6, 'never accelerate away from the player')
      assert.ok(Math.abs(o.x) < 0.35, 'no wide running arc')
      peak = Math.max(peak, o.speed)
    }
    assert.ok(peak > 3 && sighting(o, viewer).distance < ZOMBIE.reach)
    assert.ok(Math.abs(o.turnLead) < 0.1)
  }
}

// A hit still pushes a turning body back. Don't carry the twist into a
// reused lurker, or leave the head turned after the hips have stopped.
const pivot = makeZombie(11)
place(pivot, 0, -5, 2.8, 'shamble')
run(pivot, 0.15)
assert.ok(pivot.turnLead < -0.4 && pivot.speed === 0)
strike(pivot, 'torso', 0, -1)
run(pivot, 0.15)
assert.ok(pivot.z < -5 && Math.abs(pivot.turnLead) < 0.1)
place(pivot, 0, -6, 0, 'lurk')
assert.equal(pivot.turnLead, 0)

// A lurker keeps still in the dark. Light, noise or company sets it off.
const lurker = makeZombie(5)
const away: Viewer = { x: 0, z: 0, fx: 0, fz: 1 }
place(lurker, 0, -6.5, Math.PI, 'lurk')
for (let i = 0; i < 600; i++) advance(lurker, away, [], 1 / 60)
assert.deepEqual([lurker.mode, lurker.x, lurker.z], ['lurk', 0, -6.5])
run(lurker, 1)
assert.equal(lurker.mode, 'lurk')
hearShot(lurker)
run(lurker, 1.5)
assert.notEqual(lurker.mode, 'lurk')

// One to the head, three to the body, six to the limbs. The dead stay down.
for (const [part, shots] of [['head', 1], ['torso', 3], ['limb', 6]] as const) {
  const o = makeZombie(9)
  place(o, 0, -5, 0, 'shamble')
  run(o, 0.5)
  for (let i = 1; i <= shots; i++) assert.equal(strike(o, part, 0, -1), i === shots)
  assert.equal(strike(o, 'head', 0, -1), false)
  const { x, z } = o
  run(o, 2)
  assert.deepEqual([o.mode, o.x, o.z], ['dead', x, z])
  assert.ok(o.timer > 1.9)
}

// A body hit breaks a sprint and drives it back before it comes on again.
const hit = makeZombie(3)
place(hit, 0, -6, 0, 'shamble')
hit.mode = 'sprint'
hit.timer = 9
run(hit, 0.5)
const before = hit.speed
strike(hit, 'torso', 0, -1)
assert.equal(hit.mode, 'stagger')
run(hit, 0.15)
assert.ok(before > 2.5 && hit.speed < before * 0.4)
run(hit, 0.5)
assert.notEqual(hit.mode, 'stagger')

// At arm's length it swipes with alternate arms, about once a second at any frame rate.
for (const dt of [1 / 144, 1 / 30, 0.075]) {
  const o = makeZombie(11)
  place(o, 0, -1.1, 0, 'shamble')
  const arms: number[] = []
  for (let t = 0; t < 20; t += dt) if (advance(o, viewer, [], dt)) arms.push(o.arm)
  assert.ok(arms.length > 14 && arms.length < 26, `${arms.length} blows at ${dt}`)
  assert.ok(arms.every((arm, i) => !i || arm === -arms[i - 1]))
  assert.ok(Math.abs(sighting(o, viewer).distance - ZOMBIE.hold) < 0.05)
  // Out of reach, a swipe already on its way hits nothing.
  o.mode = 'claw'
  o.swipe = ZOMBIE.lands - 0.001
  assert.equal(advance(o, { ...viewer, z: 1 }, [], dt), false)
  strike(o, 'head', 0, -1)
  for (let i = 0; i < 100; i++) assert.equal(advance(o, viewer, [], dt), false)
}

// The hand is over the lens as the blow lands, and one swipe runs into the next.
{
  const over = swipeArc(ZOMBIE.lands), from = swipeArc(0), to = swipeArc(1)
  assert.ok(Math.abs(over.out) < 0.18 && Math.abs(over.up) < 0.1)
  assert.ok(swipeArc(0.3).up > 0.2 && swipeArc(0.62).out < 0)
  for (const k of ['out', 'up', 'weight'] as const) assert.ok(Math.abs(from[k] - to[k]) < 1e-9)
}

// Two bodies do not share a space.
const pair = [makeZombie(1), makeZombie(2)]
pair.forEach((o, i) => place(o, i * 0.3 - 0.15, -5, 0, 'shamble'))
for (let i = 0; i < 1800; i++) for (const o of pair) advance(o, viewer, pair, 1 / 60)
assert.ok(Math.hypot(pair[0].x - pair[1].x, pair[0].z - pair[1].z) > 0.5)

// Spawns only behind the player, at a distance.
assert.equal(spawnPoint(viewer, () => 0.5)!.z, HALL.near)
assert.equal(spawnPoint(away, () => 0.5)!.z, HALL.far)
assert.equal(spawnPoint({ ...viewer, z: 4.2 }, () => 0.5), null)
assert.equal(spawnPoint({ ...viewer, z: 1.5 }, () => 0.5), null)

// Hits: through the head, a near miss, behind the gun, along the axis, and an arm in front.
const head: Capsule = { a: [0, 1.6, -4], b: [0, 1.75, -4], radius: 0.12, part: 'head' }
const arm: Capsule = { a: [-0.3, 1.65, -3.6], b: [0.3, 1.65, -3.6], radius: 0.06, part: 'limb' }
assert.ok(Math.abs(rayCapsule([0, 1.65, 0], [0, 0, -1], head)! - 3.88) < 1e-6)
assert.equal(rayCapsule([0.13, 1.65, 0], [0, 0, -1], head), null)
assert.equal(rayCapsule([0, 1.65, 0], [0, 0, 1], head), null)
assert.ok(rayCapsule([0, 0, -4], [0, 1, 0], head) !== null)
assert.equal(firstHit([0, 1.65, 0], [0, 0, -1], [head])!.part, 'head')
assert.equal(firstHit([0, 1.65, 0], [0, 0, -1], [head, arm])!.part, 'limb')
assert.equal(firstHit([0, 3, 0], [0, 0, -1], [head, arm]), null)

// A shot can start in a reaching arm, run back along a bone, graze an
// oblique barrel, or strike a zero-length capsule at a joint.
const tilted: Capsule = { a: [-1, 0, -2], b: [1, 0, -4], part: 'limb', limb: 'arm_r', radius: 0.1 }
const forward = [0, 0, -1] as const
assert.equal(rayCapsule([0, 0, -3], forward, tilted), 0)
assert.ok(Math.abs(firstHit([0, 0, 0], forward, [tilted])!.distance - (3 - Math.SQRT2 * 0.1)) < 1e-8)
assert.equal(firstHit([0, 0, 0], forward, [tilted])!.limb, 'arm_r')
assert.ok(Math.abs(rayCapsule([0, 2, -4], [0, -1, 0], head)! - 0.13) < 1e-8)
assert.ok(Math.abs(rayCapsule([0, 1.6, 0], forward, { ...head, b: head.a })! - 3.88) < 1e-8)
assert.deepEqual(BODY.filter(shape => shape[3] !== 'limb'), TRUNK)
assert.deepEqual(BODY.filter(shape => shape[3] === 'limb').map(shape => shape[4]),
  ['arm_l', 'arm_l', 'leg_l', 'leg_l', 'arm_r', 'arm_r', 'leg_r', 'leg_r'])

// The first frame shows the full blow. The head lags the shoulders and
// the spring overshoots slightly without pulling knees backwards.
assert.ok(flinchPose(0).recoil > 0.6 && flinchPose(0).lag < 0)
assert.ok(flinchPose(0.24).recoil < 0 && Math.abs(flinchPose(0.64).recoil) < 0.02)
for (const side of ['l', 'r'] as const) {
  const arm = flinchPose(0, `arm_${side}`), leg = flinchPose(0, `leg_${side}`)
  assert.ok(arm.kick > 0.8 && !arm.knee && leg.knee > 0.6 && !leg.kick)
  assert.equal(flinchPose(0.24, `leg_${side}`).knee, 0)
}

// One entrance per interval even when the wearer turns after a long
// standstill. A blocked end retries soon. Keep the due newcomer ahead of
// an old body, and never take a body with a visible limb.
{
  const d = new Director(() => 0.5)
  const dead = makeZombie(1), due = makeZombie(2), later = makeZombie(3)
  dead.mode = 'dead'
  dead.timer = 20
  later.timer = -1
  const cast = [dead, due, later]
  const clear = () => true
  assert.equal(d.tick(1, { ...viewer, z: 4 }, cast, clear), null)
  assert.equal(d.tick(0.3, viewer, cast, clear), null)
  const spot = d.tick(0.31, viewer, cast, clear)!
  assert.equal(spot.index, 1)
  place(due, spot.x, spot.z, Math.PI, 'shamble')
  assert.equal(d.tick(1, viewer, cast, clear), null)
  assert.equal(d.tick(2, viewer, cast, () => false), null)
  dead.timer = ZOMBIE.corpse - 0.01
  assert.equal(d.tick(1, viewer, cast, clear), null)
  dead.timer += 1
  const next = d.tick(0.01, viewer, cast, clear)!
  assert.equal(next.index, 0)
  assert.ok(Math.hypot(next.x - spot.x, next.z - spot.z) >= ZOMBIE.space)
  assert.equal(hidden(new Float32Array([0, 0, 1, 0, 0, -0.1]), viewer), false)
  assert.equal(hidden(new Float32Array([0, 0, 1, 0, 0, 0.45]), viewer), true)
}

// A shot to the left shoulder turns that side first. Knees move forward,
// hips drop, and a running body carries on past its feet.
{
  const p = new Float32Array(18 * 3)
  p.set([0, 1, 0], 0)
  p.set([0.22, 1.4, 0], 12)
  p.set([-0.22, 1.4, 0], 21)
  for (const [index, x] of [[10, 0.1], [14, -0.1]]) p.set([x, 1, 0, x, 0.5, -0.05, x, 0.05, 0], index * 3)
  const old = p.slice()
  buckle(p, old, 0, 0, { x: 0.22, y: 1.4, z: 0 }, { x: 0, y: 0, z: -1 }, false)
  assert.ok(old[14] > old[23] * 3 && old[1] > p[1] && old[35] < p[35])
  const run = p.slice()
  buckle(p, run, 0, 3.5, { x: 0, y: 1.7, z: 0 }, { x: 0, y: 0, z: -1 }, true)
  assert.ok(p[2] - run[2] > p[38] - run[38])
  const dz = p[35] - old[35]
  for (let i = 0; i < 8; i++) guideKnees(p, old)
  assert.ok(p[35] >= -0.005 && p[47] >= -0.005)
  assert.ok(Math.abs(p[35] - old[35] - dz) < 1e-7)
  guideKnees(p.fill(0), old)
  assert.ok(p.every(Number.isFinite))
}
