import assert from 'node:assert/strict'
import {
  HALL, ZOMBIE, advance, firstHit, hearShot, makeZombie, place, rayCapsule, sighting, spawnPoint, strike,
  type Capsule, type Mode, type Viewer, type Zombie,
  armKick,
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

// A crossing forearm screens the opposite arm and head, regardless of list order.
const left: Capsule = { ...arm, arm: { side: 'l', forearm: false } }
const right: Capsule = { ...arm, a: [-0.3, 1.65, -3], b: [0.3, 1.65, -3], arm: { side: 'r', forearm: true } }
for (const body of [[left, head, right], [right, left, head]]) {
  assert.deepEqual(firstHit([0, 1.65, 0], [0, 0, -1], body)?.arm, right.arm)
}
assert.deepEqual(firstHit([0, 1.65, 0], [0, 0, -1], [left])?.arm, left.arm)
assert.equal(firstHit([0, 1.65, 0], [0, 0, -1], [head])?.arm, undefined)

// Axial shots have no leverage. The elbow leads the shoulder and respects
// the limits of the animated joint even if the next clip has a straighter arm.
const still = { shoulder: 0, elbow: 0 }
assert.deepEqual(armKick(0.9, 0, 0, 1), still)
assert.deepEqual(armKick(0, 0.5, 0.2, 1), still)
const early = armKick(0.93, 0.4, 0.2, 1), late = armKick(0.86, 0.4, 0.2, 1)
assert.ok(early.elbow > late.elbow && early.shoulder < late.shoulder)
for (const bend of [0, 0.01, 1.6, 2.44, 2.45]) {
  for (const lever of [-0.3, 0, 0.3]) {
    const { elbow } = armKick(0.92, 0.4, lever, bend)
    assert.ok(bend + elbow >= 0 && bend + elbow <= 2.45)
    assert.ok(elbow * lever >= 0)
  }
}
