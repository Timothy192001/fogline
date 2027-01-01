import assert from 'node:assert/strict'
import { BARGE, bargePose, makeCrowd, type Knock } from './barge.ts'
import { HALL, ZOMBIE, advance, makeZombie, place, sighting, strike, type Viewer, type Zombie } from './zombieBrain.ts'

const viewer: Viewer = { x: 0, z: 3, fx: 0, fz: -1 }
/** Facing +Z, down the hall at the player. */
function body(seed: number, x: number, z: number, mode: Zombie['mode'], speed: number, heading = 0) {
  const o = makeZombie(seed)
  place(o, x, z, heading, 'shamble')
  return Object.assign(o, { mode, speed, timer: 9 })
}

// A runner comes up behind a shambler. It goes aside, and the runner is checked.
for (const side of [-1, 1]) {
  const slow = body(1, 0.25 * side, 0, 'shamble', 0.5), fast = body(2, 0, -0.55, 'sprint', 3.6)
  const crowd = makeCrowd(), met = crowd.update([slow, fast], 1 / 60)!
  assert.ok(met.force > 0.7 && met.force <= 1)
  assert.ok(Math.abs(met.z + 0.275) < 1e-9 && Math.abs(met.x - 0.125 * side) < 1e-9, 'between the two')
  assert.ok(slow.kx * side > 1 && Math.abs(slow.kx) > Math.abs(slow.kz), 'out of the way, on the side it was already on')
  assert.ok(fast.speed < 2.4 && fast.speed > 1.5, `checked, not stopped: ${fast.speed}`)
  assert.deepEqual([slow.mode, fast.mode, slow.health], ['shamble', 'sprint', ZOMBIE.health])
  const hit = crowd.knock(slow)!, ran = crowd.knock(fast)!
  assert.deepEqual([hit.struck, ran.struck], [true, false])
  // +X is the left of a body that faces +Z. Hit from its right, it turns left.
  assert.deepEqual([hit.turn, ran.turn], [side, -side])
  assert.equal(crowd.update([slow, fast], 1 / 60), undefined, 'one barge, not one a frame')
}

// The order of the cast makes no difference, and neither does who is the viewer's nearest.
{
  const cast = () => [body(1, 0.2, 0, 'claw', 0), body(2, 0, -0.5, 'sprint', 3)]
  const one = cast(), two = cast()
  makeCrowd().update(one, 1 / 60)
  makeCrowd().update([two[1], two[0]], 1 / 60)
  one.forEach((o, i) => {
    assert.ok(Math.abs(o.kx - two[i].kx) < 1e-9 && Math.abs(o.kz - two[i].kz) < 1e-9 && o.speed === two[i].speed)
  })
}

// Dead in line against either wall, the one in front goes to the middle.
for (const heading of [0, Math.PI]) {
  for (const x of [-1.4, 1.4]) {
    const front = body(1, x, 0, 'shamble', 0.4, heading)
    const back = body(2, x, heading ? 0.6 : -0.6, 'sprint', 3.6, heading)
    makeCrowd().update([front, back], 1 / 60)
    assert.ok(front.kx * x < 0, `towards the middle from ${x}`)
  }
}

// Nothing shows for a brush, for bodies apart, or for the dead and the absent.
{
  const pairs: [Zombie, Zombie][] = [
    [body(1, 0, 0, 'shamble', 0.4), body(2, 0, -0.6, 'shamble', 0.9)],
    [body(1, 0, 0, 'shamble', 0.4), body(2, 0, -0.8, 'sprint', 3.6)],
    [body(1, 0, 0, 'sprint', 3.6), body(2, 0, -0.6, 'sprint', 3.6)],
    [body(1, 0, 0, 'dead', 0), body(2, 0, -0.6, 'sprint', 3.6)],
    [body(1, 0, 0, 'waiting', 0), body(2, 0, -0.6, 'sprint', 3.6)],
    [body(1, 0, 0, 'shamble', 0), body(2, 0, 0, 'sprint', 3.6)],
  ]
  for (const pair of pairs) {
    const crowd = makeCrowd()
    assert.equal(crowd.update(pair, 1 / 60), undefined)
    assert.ok(pair.every(o => !o.kx && !o.kz && !crowd.knock(o)))
  }
  const crowd = makeCrowd()
  assert.equal(crowd.update([body(1, 0, 0, 'shamble', 0), body(2, 0, -0.6, 'sprint', 3.6)], 0), undefined, 'paused')
}

// Shot back into the one behind it, and a sleeper that is run into wakes.
{
  const shot = body(1, 0, 0, 'shamble', 0.3), behind = body(2, 0.05, -0.6, 'shamble', 0.7)
  for (let i = 0; i < 2; i++) strike(shot, 'torso', 0, -1)
  const crowd = makeCrowd()
  assert.ok(crowd.update([shot, behind], 1 / 60))
  assert.equal(crowd.knock(behind)!.struck, true)

  const lurker = body(3, 0.1, 0, 'lurk', 0), runner = body(4, 0, -0.55, 'sprint', 3.5)
  makeCrowd().update([lurker, runner], 1 / 60)
  assert.ok(lurker.lit > 1.3)
}

// Killed part way, it goes to its ragdoll with nothing left over.
{
  const slow = body(1, 0.2, 0, 'shamble', 0.4), fast = body(2, 0, -0.55, 'sprint', 3.6), crowd = makeCrowd()
  crowd.update([slow, fast], 1 / 60)
  strike(slow, 'head', 0, 1)
  crowd.update([slow, fast], 1 / 60)
  assert.deepEqual([crowd.knock(slow), !!crowd.knock(fast)], [undefined, true])
  for (let t = 0; t < BARGE.lasts; t += 1 / 60) crowd.update([slow, fast], 1 / 60)
  assert.equal(crowd.knock(fast), undefined)
}

// Out and back without a jump, whichever part it plays.
for (const struck of [true, false]) {
  const at = (age: number) => bargePose({ age, force: 1, x: 1, z: 0, struck, turn: 1 } satisfies Knock)
  for (const end of [at(0), at(BARGE.lasts)]) for (const n of Object.values(end)) assert.ok(Math.abs(n) < 1e-9)
  let bent = 0
  for (let age = 0; age < BARGE.lasts; age += 1 / 240) {
    const a = at(age), b = at(age + 1 / 240)
    for (const k of ['lean', 'yaw', 'head'] as const) assert.ok(Math.abs(a[k] - b[k]) < 0.05, `${k} at ${age}`)
    bent = Math.max(bent, a.lean)
  }
  assert.ok(struck ? bent > 0.35 : bent > 0.1 && bent < 0.25)
}

// Three in the hall together, at any frame rate: they meet, nobody leaves the
// hall or gets inside the player, and every one of them still arrives.
for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.075]) {
  let barges = 0
  for (let seed = 1; seed <= 30; seed++) {
    const cast = [0, 1, 2].map(i => makeZombie(seed * 10 + i)), crowd = makeCrowd()
    cast.forEach((o, i) => place(o, 0.4 * (i - 1), -3 - 1.4 * i, 0, 'shamble'))
    const arrived = new Set<Zombie>()
    for (let t = 0; t < 40; t += dt) {
      if (crowd.update(cast, dt)) barges++
      for (const o of cast) {
        advance(o, viewer, cast, dt)
        if (o.mode === 'claw') arrived.add(o)
        assert.ok(Math.abs(o.x) <= HALL.x && o.z >= HALL.far && o.z <= HALL.near && Number.isFinite(o.x + o.z))
        assert.ok(sighting(o, viewer).distance > 0.55, 'never inside the camera')
      }
    }
    assert.equal(arrived.size, 3, `seed ${seed} at ${dt}`)
  }
  assert.ok(barges > 30 && barges < 30 * 25, `${barges} barges at ${dt}`)
}
console.log('bodycam barge: ok')
