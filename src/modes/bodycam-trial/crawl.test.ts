import assert from 'node:assert/strict'
import { CRAWL, collapse, crawlHand, heave, snatch } from './crawl.ts'
import { HALL, ZOMBIE, advance, makeZombie, place, sighting, strike, type Mode, type Viewer, type Zombie } from './zombieBrain.ts'
import { hearZombie, makeThroat } from './foley.ts'

const viewer: Viewer = { x: 0, z: 0, fx: 0, fz: -1 }
const run = (o: Zombie, seconds: number, dt = 1 / 60, each?: () => void, v = viewer) => {
  for (let t = 0; t < seconds; t += dt) { advance(o, v, [], dt); each?.() }
}
const standing = (seed: number, x = 0.8, z = -5) => {
  const o = makeZombie(seed)
  place(o, x, z, 0, 'shamble')
  run(o, 0.3)
  return o
}

// The first round in a leg staggers it. It comes on again, but never at a run.
for (let seed = 1; seed <= 30; seed++) {
  const o = standing(seed, 0.8, -7), modes = new Set<Mode>()
  strike(o, 'limb', 0, -1, 'l')
  assert.deepEqual([o.mode, o.leg, o.down], ['stagger', 'l', 0])
  run(o, 30, 1 / 60, () => modes.add(o.mode))
  assert.ok(modes.has('shamble') && !modes.has('sprint') && !modes.has('crawl'), `seed ${seed}`)
}

// The second puts it on the floor for good. It still gets to the player, stays
// clear of the camera, and keeps its head and heels inside the hall.
for (const dt of [1 / 144, 1 / 30, 0.075]) {
  for (let seed = 1; seed <= 30; seed++) {
    const o = standing(seed, seed % 2 ? 1.4 : -1.4, -7), modes = new Set<Mode>()
    strike(o, 'limb', 0, -1, 'l')
    assert.equal(strike(o, 'limb', 0, -1, 'r'), false)
    assert.equal(o.mode, 'slump')
    run(o, CRAWL.fall, dt)
    assert.equal(o.mode, 'slump', 'lies there first')
    run(o, 40, dt, () => {
      modes.add(o.mode)
      for (const along of [CRAWL.ahead, -CRAWL.behind]) {
        const x = o.x + along * Math.sin(o.heading), z = o.z + along * Math.cos(o.heading)
        assert.ok(Math.abs(x) <= HALL.x + 1e-9 && z >= HALL.far - 1e-9 && z <= HALL.near + 1e-9)
      }
      assert.ok(o.speed < ZOMBIE.sprint / 2)
    })
    assert.deepEqual([...modes].sort(), ['crawl', 'slump'])
    const { distance } = sighting(o, viewer)
    assert.ok(distance > 0.98 && distance < CRAWL.reach + 0.1, `seed ${seed} at ${dt}: ${distance}`)
  }
}

// It can be finished off on the floor, and a wound there does not stand it up.
const low = standing(4)
strike(low, 'limb', 0, -1, 'r')
strike(low, 'limb', 0, -1, 'r')
run(low, 2)
assert.equal(strike(low, 'torso', 0, -1), false)
assert.equal(low.mode, 'slump')
run(low, 1)
assert.equal(low.mode, 'crawl')
assert.equal(strike(low, 'head', 0, -1), true)
// The next one to use the body has its legs back.
place(low, 0, -5, 0, 'shamble')
assert.deepEqual([low.legs, low.down, low.stride], [0, 0, 0])
// Arms are not legs.
const arms = standing(6)
for (let i = 0; i < 5; i++) strike(arms, 'limb', 0, -1)
assert.deepEqual([arms.legs, arms.down], [0, 0])

// The fall starts from the standing pose and ends flat, in one direction.
assert.ok(Object.values(collapse(0)).every(v => Math.abs(v) < 1e-9))
assert.ok(Object.values(collapse(9)).every(v => Math.abs(v - 1) < 1e-9))
for (let t = 0, last = 0; t < CRAWL.fall; t += 0.01) {
  const { pitch } = collapse(t)
  assert.ok(pitch >= last)
  last = pitch
}

// A planted hand holds its place on the tiles, and nothing jumps.
for (const side of ['l', 'r'] as const) {
  let planted = 0
  for (let s = 0; s < 2; s += 0.002) {
    const a = crawlHand(s, side), b = crawlHand(s + 0.002, side)
    assert.ok(a.lift >= 0 && Math.hypot(b.ahead - a.ahead, b.lift - a.lift) < 0.01)
    if (a.lift || b.lift) continue
    planted++
    assert.ok(Math.abs(b.ahead - a.ahead + 0.002 * CRAWL.stride) < 1e-9)
  }
  assert.ok(planted > 500)
}
// There is always one down, and only one hand snatches at a time.
for (let s = 0; s < 1; s += 0.01) {
  assert.ok(!crawlHand(s, 'l').lift || !crawlHand(s, 'r').lift)
  assert.ok(heave(s) > 0)
  assert.equal(snatch(9 * s, 'l') * snatch(9 * s, 'r'), 0)
}

// It is heard to hit the floor once, then only ever drags.
const throat = makeThroat(), heard: string[] = []
let z = -5
hearZombie(throat, { x: 0, z, alive: true }, 5, 1 / 60, () => 0.5)
for (let i = 0; i < 600; i++) heard.push(...hearZombie(throat, { x: 0, z: z += 0.008, alive: true, down: true }, 5, 1 / 60, () => 0.5))
assert.equal(heard.filter(c => c === 'drop').length, 1)
assert.ok(heard.filter(c => c === 'drag').length >= 10 && !heard.includes('step') && !heard.includes('run'))
