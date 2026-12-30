import assert from 'node:assert/strict'
import { HALL, generator, type Vec } from './asylum.ts'
import { TRAIL, Wound, dropsBy, entryWound, letGo, trailBudget, type Drop } from './bloodTrail.ts'
import type { Capsule } from './zombieBrain.ts'

const near = (a: number, b: number, slack: number) => assert.ok(Math.abs(a - b) <= slack, `${a} is not ${b}`)

// The wound goes on the part the round meets first.
const chest: Capsule = { a: [0, 1, -3], b: [0, 1.4, -3], radius: 0.165, part: 'torso' }
const arm: Capsule = { a: [0.1, 1.2, -2.5], b: [-0.1, 1.2, -2.5], radius: 0.055, part: 'limb' }
assert.equal(entryWound([0, 1.2, 0], [0, 0, -1], [chest, arm])?.index, 1)
assert.equal(entryWound([0, 1.05, 0], [0, 0, -1], [chest, arm])?.index, 0)
assert.equal(entryWound([1, 1.2, 0], [0, 0, -1], [chest, arm]), null)

// It pours, then drips, and never quite stops while the body is up.
const second = (t: number) => dropsBy(t + 1, 'torso', 1) - dropsBy(t, 'torso', 1)
assert.ok(second(0) > 3 * second(8))
assert.ok(second(60) >= TRAIL.drip * 0.99)
assert.ok(dropsBy(5, 'limb', 1) < dropsBy(5, 'torso', 1))
near(dropsBy(5, 'torso', 0.5), dropsBy(5, 'torso', 1) / 2, 1e-9)
assert.equal(dropsBy(5, 'torso', 0), 0)

/** Hit at rest, then a run down the hall. */
function run(fps: number, speed = 3.5, seconds = 2, gore = 1) {
  const wound = new Wound('torso', generator(4)), drops: Drop[] = []
  for (let i = 0; i <= seconds * fps; i++) drops.push(...wound.bleed(1 / fps, [0, 1.2, -6 + speed * i / fps], 0, gore))
  return drops
}

// As many drops at any frame rate, strung out and not in heaps.
const smooth = run(120)
for (const fps of [14, 30, 60]) {
  const drops = run(fps)
  near(drops.length, smooth.length, 2)
  // Past the first stride. It starts at a full run, which carries drops clear of the start.
  const z = drops.map(d => d.z).filter(at => at > -4.3).sort((a, b) => a - b)
  const gap = Math.max(...z.slice(1).map((at, i) => at - z[i]))
  assert.ok(gap < 0.9, `${gap} m of clean floor at ${fps} fps`)
  assert.ok(z.at(-1)! - z[0] > 5)
}
assert.ok(run(60, 3.5, 2, 0.5).length < smooth.length * 0.6)
assert.equal(run(60, 3.5, 2, 0).length, 0)

// A drop from a running body lands ahead of where it left, long in that direction.
const mean = (list: number[]) => list.reduce((sum, n) => sum + n, 0) / list.length
const at: Vec = [0, 1.2, 0]
const many = (vx: number, vz: number) => {
  const random = generator(9)
  return Array.from({ length: 200 }, () => letGo(at, vx, vz, 0, 1, random)!)
}
const still = many(0, 0), ran = many(3.7, 0)
assert.ok(still.every(d => d.length / d.width < 1.02))
assert.ok(mean(ran.map(d => d.length / d.width)) > 1.15)
near(mean(ran.map(d => d.heading)), Math.PI / 2, 0.05)
near(mean(ran.map(d => d.x)), 3.7 * Math.sqrt(2.4 / 9.8), 0.05)
for (const d of [...still, ...ran]) {
  assert.ok(d.width >= TRAIL.size[0] && d.width <= TRAIL.size[1])
  near(d.delay, Math.sqrt(2.4 / 9.8), 1e-6)
}

// Nothing is laid on the floor past a wall, and a raised floor is met sooner.
assert.equal(letGo([HALL.wall - 0.05, 1.2, 0], 4, 0, 0, 1, generator(1)), null)
assert.ok(letGo(at, 0, 0, 0.6, 1, generator(1))!.delay < 0.4)

// A body being put somewhere else is not bleeding its way there.
const moved = new Wound('head', generator(2))
moved.bleed(1 / 60, [0, 1.6, 4], 0, 1)
assert.equal(moved.bleed(0.5, [0, 1.6, -6], 0, 1).length, 0)
assert.equal(moved.bleed(0, [0, 1.6, -6], 0, 1).length, 0)

for (const quality of ['low', 'auto', 'high']) {
  const { drops, fading } = trailBudget(quality)
  assert.ok(fading < drops)
}
