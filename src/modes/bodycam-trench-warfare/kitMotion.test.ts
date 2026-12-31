import assert from 'node:assert/strict'
import { KitMotion } from './kitMotion.ts'
import { DAYLIGHT_LAMP, Exposure, beamReturn } from './exposure.ts'
import { advanceCamera, cameraPose, startCamera } from '../bodycam-trial/cameraMotion.ts'
import { START, TRENCH } from './layout.ts'

const still = { speed: 0, stride: 0, aiming: false, sprinting: false, yaw: 0, pitch: 0 }
const level = cameraPose(startCamera(still), 0, false)

// Measure the full displacement, including the Trial's stride, in metres
// and radians. Cover both phone and desktop update rates.
function simulate(speed: number, hz = 60, mud = false, reduced = false, aiming = false) {
  const kit = new KitMotion()
  const player = { ...still, speed, sprinting: speed > 2.6, aiming }
  let motion = startCamera(still)
  let breaths = 0, roll = 0, side = 0, low = Infinity, high = -Infinity
  let prev = level, verticalRate = 0, rollRate = 0
  for (let i = 0; i < 12 * hz; i++) {
    player.stride = speed * (i + 1) / hz
    motion = advanceCamera(motion, player, 1 / hz)
    const trial = cameraPose(motion, player.stride, reduced)
    const pose = kit.step(1 / hz, player, mud, reduced, trial)
    if (pose.gasp?.way === 'in') breaths++
    verticalRate = Math.max(verticalRate, Math.abs(pose.y - prev.y) * hz)
    rollRate = Math.max(rollRate, Math.abs(pose.roll - prev.roll) * hz)
    prev = pose
    if (i < hz) continue
    side = Math.max(side, Math.abs(pose.x))
    roll = Math.max(roll, Math.abs(pose.roll))
    low = Math.min(low, pose.y)
    high = Math.max(high, pose.y)
    assert.ok(Math.abs(pose.pitch) < 0.013)
  }
  return { breaths, roll, side, low, high, travel: high - low, verticalRate, rollRate, kit }
}

const idle = simulate(0)
const walk = simulate(1.85)
const wet = simulate(1.85, 60, true)
const run = simulate(3.6)
assert.ok(idle.travel > 0.001 && idle.travel < 0.002 && idle.roll < 0.003)
assert.ok(wet.low < walk.low - 0.02 && wet.low > walk.low - 0.03)
assert.ok(wet.breaths >= walk.breaths && run.breaths > wet.breaths)
for (const hz of [30, 60, 144]) {
  for (const speed of [1.85, 3.6]) {
    const gait = simulate(speed, hz)
    assert.ok(gait.travel > 0.008 && gait.travel < 0.025)
    assert.ok(gait.side > 0.008 && gait.side < 0.019 && gait.roll < 0.012)
    assert.ok(gait.verticalRate < 0.21 && gait.rollRate < 0.14)
    assert.ok(Math.abs(gait.travel - (speed > 2.6 ? run : walk).travel) < 0.002)
  }
}
assert.ok(simulate(3.6, 60, true, true).roll < run.roll * 0.2)
assert.ok(simulate(1.25, 60, false, false, true).travel < simulate(1.25).travel * 0.55)

// A boot leaving the boards cannot drop the view by a full step in one frame.
const edge = new KitMotion()
assert.ok(edge.step(1 / 30, still, true, false, level).y > -0.002)
let winded = 0, rested = 0
for (let i = 0; i < 40 * 60; i++) {
  const p = run.kit.step(1 / 60, still, false, false, level)
  if (i > 60) assert.ok(Math.abs(p.roll) < 0.003)
  if (i < 240) winded = Math.max(winded, p.y)
  if (i > 36 * 60) rested = Math.max(rested, p.y)
}
assert.ok(winded > 2 * rested)

function kick(seed: number, dt: number, reduced = false) {
  const kit = new KitMotion()
  kit.fire(seed)
  const peak = kit.step(dt, still, false, reduced, level)
  const settled = kit.step(0.4, still, false, reduced, level)
  assert.ok(Math.abs(settled.roll) < 0.003 && Math.abs(settled.pitch) < 0.005)
  return peak
}
assert.ok(kick(0.1, 0.075).pitch > 0.08)
assert.ok(kick(0.1, 0.075, true).pitch < 0.02)
assert.ok(kick(0.25, 1 / 60).roll * kick(0.75, 1 / 60).roll < 0)

function beam(x: number, y: number, z: number) {
  return beamReturn({ ...START, y: TRENCH.chest }, { x, y, z }, DAYLIGHT_LAMP, 1.3)
}
const wall = beam(1, 0, 0), floor = beam(0, -1, 0), bay = beam(0, 0, -1)
assert.ok(wall > floor && floor > bay && bay > 0)
assert.equal(beam(0, 1, 0), 0)
const meter = new Exposure()
const { gain: bright, shutter: brief } = meter.step(2, wall, 4, false, 1)
assert.ok(bright > 1.2 && bright < 1.35)
const shade = meter.step(0.15, bay, 0, false, -0.5).gain
assert.ok(shade > bright && shade < 1.65)
const { gain: normal, shutter: long } = meter.step(3, bay, 0, false, -0.5)
assert.ok(brief < long && long < 1 / 400)
assert.ok(normal > 1.65)
meter.fire()
assert.ok(meter.step(0.075, bay, 0, false, -0.5).gain > normal * 1.3)
for (let i = 0; i < 180; i++) assert.ok(meter.step(1 / 60, bay, 0, false, -0.5).gain > normal * 0.88)
assert.ok(Math.abs(meter.step(0, bay, 0, false, -0.5).gain - normal) < 0.002)
meter.fire()
assert.equal(meter.step(0.016, bay, 0, true, 0).flash, 0)
console.log('bodycam trench camera and exposure tests passed')
