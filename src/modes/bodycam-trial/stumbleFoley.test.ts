import assert from 'node:assert/strict'
import { hearZombie, makeThroat } from './foley.ts'
import { makeStumble, STUMBLE } from './stumble.ts'
import { catchToe, hearStumble, toeScuff } from './stumbleFoley.ts'

// Structural stand-ins for the posed joints. The test runs without a renderer.
type Node = Parameters<typeof catchToe>[0]
const floor = 0.5
const walker = { x: 0.3, z: -3, heading: Math.PI / 2, speed: 3.4, random: () => 0.5 }
function trip(force: number) {
  const position = {
    x: walker.x, y: floor, z: walker.z,
    clone() { return { ...this } },
    set(x: number, y: number, z: number) { return Object.assign(this, { x, y, z }) },
  }
  const root = { position, visible: true } as unknown as Node
  const motion = { ...makeStumble(), age: 0, force, tread: 0.1 }
  const entry = { root, alive: true }
  let clearance = 0
  function joint(x: number, offset: number) {
    return { getWorldPosition: (v: typeof position) =>
      v.set(x, floor + motion.tread + clearance + offset, walker.z) } as unknown as Node
  }
  const hits: { name: string; x: number; y: number; volume: number }[] = []
  catchToe(root, walker, motion, floor, joint(0.8, 0.14), joint(0.9, 0.03))
  function tick(age: number, gap: number) {
    motion.age = age
    clearance = gap
    return hearStumble(entry, ({ x, y }, name, { volume }) => hits.push({ name, x, y, volume }))
  }
  return { entry, tick, hits }
}

const slow = trip(0.21)
for (const fps of [15, 30, 60, 144]) {
  const run = trip(0.95)
  for (let frame = 0; frame <= fps; frame++) {
    const age = frame / fps
    run.tick(age, age > 0.08 && age < 0.42 ? 0.13 : 0.02)
    if (age < 0.42) assert.equal(run.hits.length, 1)
  }
  assert.deepEqual(run.hits.map(h => h.name), ['toeScuff', 'bootPlant'])
  assert.equal(run.hits[0].x, walker.x + STUMBLE.toe)
  assert.equal(run.hits[1].x, 0.9, 'the ball touched down first')
  assert.equal(run.hits[1].y, floor + 0.1)
  assert.equal(run.tick(1, 0), false)
}
slow.tick(0, 0.15)
slow.tick(0.2, 0)
assert.deepEqual(slow.hits.map(h => h.name), ['toeScuff'])
for (const stop of ['death', 'reuse', 'hidden', 'no lift']) {
  const run = trip(1)
  run.tick(0, stop === 'no lift' ? 0 : 0.2)
  assert.ok(run.hits[0].volume > slow.hits[0].volume)
  if (stop === 'death') run.entry.alive = false
  if (stop === 'hidden') run.entry.root.visible = false
  run.tick(stop === 'reuse' ? Infinity : 0.4, 0)
  assert.equal(run.tick(0.5, 0), false)
  assert.equal(run.hits.length, 1)
}

// Suppress a coincident stride without swallowing pain or deferring a step.
const throat = makeThroat()
Object.assign(throat, { alive: true, ground: 0.57, hit: 'body' })
const hear = (z: number, stumbling: boolean) => hearZombie(throat, { x: 0, z, alive: true, stumbling }, 3, 0.05, () => 0.5)
assert.deepEqual(hear(0.05, true), ['pain'])
assert.deepEqual(hear(0.10, false), [])
for (let i = 3; i <= 12; i++) hear(i * 0.05, false)
assert.deepEqual(hear(0.65, false), ['step'])

for (const sr of [22050, 44100, 48000, 96000]) {
  const d = toeScuff(sr, 31)
  assert.deepEqual(d, toeScuff(sr, 31))
  const variant = toeScuff(sr, 48)
  assert.ok(d.some((sample, i) => sample !== variant[i]))
  assert.ok(d.every(v => Math.abs(v) <= 0.801))
  assert.ok(d[0] === 0 && d[d.length - 1] === 0)
  assert.ok(d.slice(sr * 0.08).some(v => Math.abs(v) > 0.05), 'cloth follows the initial knock')
}
