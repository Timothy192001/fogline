import assert from 'node:assert/strict'
import { GAIN, advanceGain, aimGain, readLight, sceneLight, startGain, turnUp } from './autoGain.ts'
import { BODYCAM_POSTFX as fx } from './postfx.ts'

const near = (a: number, b: number, by: number) => assert.ok(Math.abs(a - b) <= by, `${a} is not within ${by} of ${b}`)
const cells = GAIN.columns * GAIN.rows
const PEDESTAL = 0.002

/** What the finish pass shows for grey light, as a display byte. */
function show(light: number, gain = 1) {
  const x = light * gain
  const y = 1 - Math.exp(-x * (1 + fx.highlightGain * x)) + PEDESTAL
  return 255 * Math.min(1, y) ** (1 / 2.2)
}
const picture = (light: (cell: number) => number, gain = 1) =>
  Array.from({ length: cells * 4 }, (_, i) => i % 4 === 3 ? 255 : show(light(i >> 2), gain))
const read = (light: (cell: number) => number, gain = 1) => readLight(picture(light, gain), gain, fx.highlightGain, PEDESTAL)

// It works back through the shoulder to the light in the hall.
for (const x of [0, 0.004, 0.05, 0.4]) {
  near(sceneLight(1 - Math.exp(-x * (1 + fx.highlightGain * x)), fx.highlightGain), x, 1e-9)
}
near(sceneLight(0.3, 0), -Math.log(0.7), 1e-12)
assert.ok(Number.isFinite(sceneLight(1, fx.highlightGain))) // a blown-out bulb
assert.equal(sceneLight(-0.002, fx.highlightGain), 0) // grain below black

// So its own gain never changes the reading, and it cannot chase itself.
near(read(() => 0.012), 0.012, 1e-6)
near(read(() => 0.012, GAIN.most), 0.012, 1e-6)

// Light in the middle of the picture counts for more than at the edge.
const middle = 4 * GAIN.columns + 8
assert.ok(read(c => c === middle ? 0.2 : 0.005) > 2 * read(c => c === 0 ? 0.2 : 0.005) - 0.005)

// The opening view and anything brighter keep the grade exactly as tuned.
const settle = (light: number, from = startGain(), seconds = 8, fps = 60) => {
  aimGain(from, light)
  for (let i = 0; i < seconds * fps; i++) advanceGain(from, 1 / fps)
  return from
}
assert.equal(settle(GAIN.neutral).now, 0)
assert.equal(settle(0.3).now, 0)

// Darker views open up, by less than the light that is missing, and never far.
const dim = Math.exp(settle(GAIN.neutral / 2).now)
assert.ok(dim > 1.3 && dim < 1.6, `${dim}`)
const pitch = Math.exp(settle(0).now)
assert.ok(pitch <= GAIN.most && pitch > GAIN.most - 0.03, `${pitch}`)

// An unusable reading leaves the last one standing.
const held = settle(0.004)
const { want } = held
aimGain(held, NaN)
assert.equal(held.want, want)

// Slow to open up, quicker to stop down, but late enough both ways to be seen.
const half = (o: ReturnType<typeof startGain>, fps: number) => {
  const target = (o.now + o.want) / 2, sign = Math.sign(o.want - o.now)
  let t = 0
  while (sign * (target - o.now) > 0) { advanceGain(o, 1 / fps); t += 1 / fps }
  return t
}
for (const fps of [13, 30, 60, 144]) {
  const o = startGain()
  aimGain(o, 0)
  near(half(o, fps), 0.63, 1 / fps + 0.01)
  const back = settle(0)
  aimGain(back, 1)
  near(half(back, fps), 0.154, 1 / fps + 0.01)
}

// Small changes, such as a lamp flickering or a step's bob, do not set it off.
const still = settle(GAIN.neutral / 2), before = still.now
aimGain(still, GAIN.neutral / 2 * 1.12)
advanceGain(still, 1)
assert.equal(still.now, before)
advanceGain(still, 0)
assert.equal(still.now, before)

// Gain lasts for one draw. The shared settings come back exactly.
const saved = { ...fx }
const restore = turnUp(fx, 1.5)
near(fx.exposure, saved.exposure * 1.5, 1e-12)
restore()
assert.deepEqual({ ...fx }, saved)
const quiet = { exposure: 1 } // a finish pass that has no grain setting
turnUp(quiet, 2)()
assert.deepEqual(quiet, { exposure: 1 })
console.log('Bodycam automatic gain tests passed')
