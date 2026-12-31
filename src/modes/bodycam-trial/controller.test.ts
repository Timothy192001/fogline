import assert from 'node:assert/strict'
import { BUTTON, PAD } from '../../engine/gamepad.ts'
import { CONTROLLER as C, makePadReader, padLook, padStep, padWalk } from './controller.ts'

const near = (a: number, b: number, by = 1e-9) => assert.ok(Math.abs(a - b) <= by, `${a} should be ${b}`)
const speed = (w: { side: number; forward: number }) => Math.hypot(w.side, w.forward)

// A creep, a walk and a run, all on the one stick. Forward is up, so -Y.
assert.deepEqual(padWalk(0, 0, false), { side: 0, forward: 0 })
near(padWalk(0, -0.2, false).forward, C.walk / 4)
near(padWalk(0, -C.stroll, false).forward, C.walk)
near(padWalk(0, -1, false).forward, C.sprint)
near(padWalk(0, -0.5, true).forward, C.sprint) // clicked
// Never a run sideways or backwards, clicked or not.
for (const running of [false, true]) {
  near(padWalk(1, 0, running).side, C.walk)
  near(padWalk(0, 1, running).forward, -C.walk)
  near(speed(padWalk(-0.8, 0.8, running)), C.walk)
}
// No faster off the corners, faster with every bit of push, and no jumps
// on the way round.
near(speed(padWalk(1, -1, false)), speed(padWalk(Math.SQRT1_2, -Math.SQRT1_2, false)))
for (let i = 1, was = 0; i <= 200; i++) {
  const now = padWalk(0, -i / 200, false).forward
  assert.ok(now > was && now - was < 0.07)
  was = now
}
for (let i = 1; i <= 360; i++) {
  const at = (d: number) => speed(padWalk(Math.sin(d * Math.PI / 180), -Math.cos(d * Math.PI / 180), false))
  assert.ok(Math.abs(at(i) - at(i - 1)) < 0.16)
  near(at(i), at(-i))
}

// Right turns right and down looks down, by the same amount at any frame rate.
const settings = { sensitivity: 1, aimSensitivity: 0.7, padSensitivity: 1, invertY: false }
const full = padLook(1, 1, 1 / 60, settings, false)
assert.ok(full.yaw < 0 && full.pitch < 0)
near(full.yaw * 60, -2.53)
near(padLook(1, 0, 1 / 30, settings, false).yaw, 2 * full.yaw)
near(padLook(1, 0, 1 / 60, settings, true).yaw, 0.7 * full.yaw)
near(padLook(0, 1, 1 / 60, { ...settings, invertY: true }, false).pitch, -full.pitch)
assert.ok(padLook(0.5, 0, 1 / 60, settings, false).yaw > 0.4 * full.yaw) // half a push pans slowly
assert.equal(padLook(1, 0, 5, settings, false).yaw, padLook(1, 0, PAD.maxDt, settings, false).yaw)

// The legs settle on the stick's speed, along the way the wearer faces.
for (const [yaw, x, z] of [[0, 0, -1], [Math.PI / 2, -1, 0], [Math.PI, 0, 1]]) {
  let v = { x: 0, z: 0 }
  for (let i = 0; i < 120; i++) v = padStep(v, { side: 0, forward: 1.85 }, yaw, 1 / 60)
  near(v.x, 1.85 * x, 1e-6)
  near(v.z, 1.85 * z, 1e-6)
}
near(padStep({ x: 0, z: 0 }, { side: 1, forward: 0 }, 0, 10).x, 1) // right is +X at yaw 0
const once = padStep({ x: 0, z: 0 }, { side: 0, forward: 1 }, 0, 0.05)
const half = padStep({ x: 0, z: 0 }, { side: 0, forward: 1 }, 0, 0.025)
near(padStep(half, { side: 0, forward: 1 }, 0, 0.025).z, once.z)

// Buttons act once a press.
function pad(held: number[] = [], axes = [0, 0, 0, 0], index = 0) {
  return {
    index, axes, connected: true, mapping: 'standard', timestamp: 0,
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: held.includes(i), value: held.includes(i) ? 1 : 0 })),
  }
}
const read = makePadReader()
// The trigger was down before the hall was. It has to be let go first.
assert.equal(read(pad([BUTTON.rt]), false).fire, false)
assert.equal(read(pad([BUTTON.rt]), false).fire, false)
assert.equal(read(pad(), false).fire, false)
assert.equal(read(pad([BUTTON.rt]), false).fire, true)
assert.equal(read(pad([BUTTON.rt]), false).fire, false)
const busy = read(pad([BUTTON.x, BUTTON.lt, BUTTON.start]), false)
assert.ok(busy.reload && busy.brace && busy.quit)
assert.ok(read(pad([BUTTON.lt]), false).brace)

// Worn sticks do not creep. A clicked run ends when the stick is let go.
assert.deepEqual(read(pad([], [0.1, -0.1, 0.1, 0]), false), {
  walk: { side: 0, forward: 0 }, look: [0, 0], brace: false, fire: false, reload: false, quit: false,
})
near(read(pad([BUTTON.l3], [0, -0.6, 0, 0]), false).walk.forward, C.sprint)
near(read(pad([], [0, -0.6, 0, 0]), false).walk.forward, C.sprint)
assert.equal(read(pad(), false).walk.forward, 0)
assert.ok(read(pad([], [0, -0.6, 0, 0]), false).walk.forward < C.walk)

// The menu highlight has the pad, then hands it back with a button still down.
assert.equal(read(pad([BUTTON.rt], [0, -1, 1, 0]), true).fire, false)
assert.equal(read(pad([BUTTON.rt], [0, -1, 1, 0]), true).walk.forward, 0)
assert.equal(read(pad([BUTTON.rt]), false).fire, false)
// So does another pad, or the same one coming back.
assert.equal(read(pad([BUTTON.x], undefined, 1), false).reload, false)
assert.equal(read(null, false).walk.forward, 0)
assert.equal(read(pad([BUTTON.x], undefined, 1), false).reload, false)
