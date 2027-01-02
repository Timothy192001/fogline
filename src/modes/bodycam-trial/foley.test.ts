import assert from 'node:assert/strict'
import { advance, makeZombie, place } from './zombieBrain.ts'
import {
  FOLEY, bodyLanding, bootStep, drip, footfalls, hallEcho, hearZombie, makeThroat, pistolBurst, rayNear, reloadCues, rustle, seeded,
} from './foley.ts'

// Feet land at the bottom of the camera's bob, left then right.
const { strideLength } = FOLEY
assert.deepEqual(footfalls(0, strideLength * 0.374), [])
assert.deepEqual(footfalls(0, strideLength * 0.376), [0])
assert.deepEqual(footfalls(0, strideLength), [0, 1])
assert.deepEqual(footfalls(5, 5), [])
for (const frame of [0.011, 0.26, 2.3]) {
  // No step is lost or doubled at any frame rate, whatever the frame ends on.
  const heard: number[] = []
  for (let s = 0; s < 40; s += frame) heard.push(...footfalls(s, Math.min(40, s + frame)))
  assert.deepEqual(heard, footfalls(0, 40))
  assert.ok(heard.every((foot, i) => foot === i % 2))
}

// A reload plays every cue once and in order. Only a dry pistol runs its slide.
for (const frames of [3, 17, 150]) {
  for (const empty of [true, false]) {
    const cues = Array.from({ length: frames }, (_, i) => reloadCues(i / frames, (i + 1) / frames, empty)).flat()
    assert.deepEqual(cues, ['reach', 'release', 'clatter', 'seat', ...(empty ? ['slide'] : [])])
  }
}

/** Walk one zombie towards the player for a while and note what it says. */
function follow(speed: number, time: number, distance: number, dt = 1 / 60) {
  const o = makeThroat(), random = seeded(5)
  hearZombie(o, { x: 0, z: 0, alive: true }, distance, dt, random)
  const cues = []
  for (let t = dt; t < time; t += dt) cues.push(...hearZombie(o, { x: 0, z: speed * t, alive: true }, distance, dt, random))
  return { o, cues }
}
const count = (cues: string[], cue: string) => cues.filter(c => c === cue).length

const shamble = follow(0.72, 20, 5).cues
assert.ok(count(shamble, 'groan') >= 3 && count(shamble, 'screech') === 0)
assert.ok(Math.abs(count(shamble, 'drag') - count(shamble, 'step')) <= 1 && count(shamble, 'step') > 8)
const run = follow(3.7, 1, 5).cues
assert.equal(run.filter(c => c !== 'run' && c !== 'step' && c !== 'drag')[0], 'screech')
assert.equal(count(run, 'screech'), 1)
assert.ok(count(run, 'run') >= 2)
assert.ok(count(follow(0, 20, 5).cues, 'idle') >= 2)
assert.ok(count(follow(0, 6, 1).cues, 'attack') >= 3)

// Run alternating swings through the AI. Each cry should precede the vest
// hit by 16% of that swing, within one frame of sampling error.
for (const dt of [1 / 144, 1 / 30, 0.075]) {
  const actor = makeZombie(41), voice = makeThroat(), random = seeded(7)
  place(actor, 0, -0.8, 0, 'shamble')
  let cry = -1, hits = 0
  for (let time = 0; time < 10; time += dt) {
    const landed = advance(actor, { x: 0, z: 0, fx: 0, fz: -1 }, [], dt)
    const swipe = actor.mode === 'claw' ? actor.swipe : null
    const cues = hearZombie(voice, { x: actor.x, z: actor.z, alive: true, swipe }, 0.8, dt, random)
    if (cues.includes('attack')) {
      assert.equal(cry, -1, 'only one cry per swing')
      cry = time
    }
    if (landed) {
      assert.ok(cry >= 0 && time > cry)
      assert.ok(Math.abs(time - cry - 0.16 * actor.swipeTime) <= dt)
      cry = -1
      hits++
    }
  }
  assert.ok(hits >= 8)
}

// Stagger before the arm starts forward. Even an expired timer at point
// blank cannot turn the pain or the following recovery into an attack.
{
  const voice = makeThroat(), random = seeded(7)
  const near = { x: 0, z: -0.8, alive: true }
  const hear = (swipe: number | null, dt = 0.05) => hearZombie(voice, { ...near, swipe }, 0.8, dt, random)
  hear(null)
  voice.wait = 0
  assert.deepEqual(hear(0.24), [])
  voice.hit = 'body'
  assert.deepEqual(hear(null), ['pain'])
  for (let i = 0; i < 80; i++) assert.ok(!hear(null).includes('attack'))
  assert.deepEqual(hear(0.29), [])
  assert.deepEqual(hear(0.31, 0), [])
  assert.deepEqual(hear(0.31), ['attack'])
  assert.deepEqual(hear(0.31), [])
}

// Deaths. A head shot is silent but for the body landing, and the dead say nothing.
for (const [part, expected] of [['head', ['fall']], ['body', ['die', 'fall']], [null, ['die', 'fall']]] as const) {
  const { o } = follow(1, 1, 5)
  o.hit = part
  assert.deepEqual(hearZombie(o, { x: o.x, z: o.z, alive: false }, 5, 0.016, seeded(1)), expected)
  for (let i = 0; i < 600; i++) assert.deepEqual(hearZombie(o, { x: o.x, z: o.z, alive: false }, 5, 0.016, seeded(1)), [])
  // Reused somewhere else: the jump is not a sprint.
  assert.deepEqual(hearZombie(o, { x: 1, z: -7, alive: true }, 5, 0.016, seeded(1)), [])
  assert.equal(o.running, false)
}
// A fall can outlast the old fixed delay. Listen once at whichever part
// of the torso touches first, even if the body slides or bounces later.
const root = { x: 0, y: 2, z: -4 }
function falling() {
  const o = makeThroat()
  hearZombie(o, { ...root, alive: true }, 4, 0.02, seeded(1))
  hearZombie(o, { ...root, alive: false }, 4, 0.02, seeded(1))
  return o
}
for (const dt of [1 / 120, 1 / 30, 0.075]) {
  const o = falling()
  const hip = { x: 0.3, y: 2.6, z: -4.5 }, chest = { x: 0.4, y: 2.7, z: -4.9 }
  for (let t = 0; t < 0.7; t += dt) assert.equal(bodyLanding(o, dt, root, hip, chest), undefined)
  chest.y = 2.13
  assert.equal(bodyLanding(o, 0, root, hip, chest), undefined)
  assert.deepEqual(bodyLanding(o, dt, root, hip, chest), { x: 0.4, y: 2.02, z: -4.9 })
  hip.y = 2.11
  assert.equal(bodyLanding(o, dt, root, hip, chest), undefined)
  assert.deepEqual(bodyLanding(falling(), dt, root, hip, chest), { x: 0.3, y: 2.02, z: -4.5 })
}
const missing = falling()
assert.equal(bodyLanding(missing, 0.4, root), undefined)
assert.deepEqual(bodyLanding(missing, 0.03, root), { x: 0, y: 2.02, z: -4 })
const caught = falling(), chest = { x: 0.5, y: 2.5, z: -4.5 }
assert.equal(bodyLanding(caught, 0.6, root, undefined, chest), undefined)
assert.deepEqual(bodyLanding(caught, 1, root, undefined, chest), { x: 0.5, y: 2.02, z: -4.5 })
assert.equal(bodyLanding(caught, 1, root, undefined, chest), undefined)
const reused = falling()
hearZombie(reused, { ...root, alive: true }, 4, 0.02, seeded(1))
assert.equal(bodyLanding(reused, 2, root), undefined)

const hurt = follow(1, 1, 5).o
hurt.hit = 'body'
assert.ok(hearZombie(hurt, { x: hurt.x, z: hurt.z, alive: true }, 5, 0.016, seeded(1)).includes('pain'))
assert.equal(hurt.hit, null)
// A paused frame keeps the hit for the next one.
hurt.hit = 'body'
assert.deepEqual(hearZombie(hurt, { x: hurt.x, z: hurt.z, alive: true }, 5, 0, seeded(1)), [])
assert.equal(hurt.hit, 'body')

assert.ok(Math.abs(rayNear([0, 1, 0], [0, 0, -1], [0, 0, -4], [0, 2, -4], 0.1)! - 4) < 1e-9)
assert.equal(rayNear([0.2, 1, 0], [0, 0, -1], [0, 0, -4], [0, 2, -4], 0.1), null)
assert.equal(rayNear([0, 1, 0], [0, 0, 1], [0, 0, -4], [0, 2, -4], 0.1), null) // behind
assert.equal(rayNear([0, 3, 0], [0, 0, -1], [0, 0, -4], [0, 2, -4], 0.1), null) // over its head

// Synthesis: finite, repeatable, varied, never clipped, and silent at the end.
const energy = (d: Float32Array, from = 0, to = d.length) => d.subarray(from, to).reduce((sum, v) => sum + v * v, 0)
for (const rate of [44100, 48000]) {
  for (const make of [bootStep, rustle, drip, hallEcho, pistolBurst]) {
    const a = make(rate, 3)
    assert.ok(a.every(Number.isFinite) && a.every(v => Math.abs(v) <= 1.0001), make.name)
    assert.ok(energy(a) > 0.1 && Math.abs(a[a.length - 1]) < 1e-3, make.name)
    assert.deepEqual(make(rate, 3), a)
    assert.ok(make(rate, 4).some((v, i) => v !== a[i]), make.name)
  }
  // Immediate attack, audible body and no second baked-in room tail.
  const shot = pistolBurst(rate, 31), ms = (n: number) => Math.floor(n * rate / 1000)
  assert.ok(energy(shot, 0, ms(5)) > 0.15 * energy(shot))
  assert.ok(energy(shot, ms(15), ms(100)) > 0.05 * energy(shot))
  assert.ok(energy(shot, ms(180)) < 0.005 * energy(shot))
  const step = bootStep(rate, 3)
  assert.ok(energy(step, 0, Math.floor(rate * 0.08)) > 0.8 * energy(step)) // a step, not a hiss
  const echo = hallEcho(rate, 3), second = (t: number) => Math.floor(rate * t)
  assert.ok(energy(echo, 0, second(0.005)) < 0.005 * energy(echo)) // leaves room for the sound itself
  assert.ok(energy(echo, second(0.5), second(0.8)) < 0.05 * energy(echo, 0, second(0.3)))
  assert.ok(energy(echo, second(0.5), second(0.8)) > 0)
}
