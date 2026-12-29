import assert from 'node:assert/strict'
import { EYE_SHINE, advanceLife, eyeShine, type Lamp } from './eyeShine.ts'
import { FLASHLIGHT } from './lighting.ts'

// The lens at the origin looking down -Z, with the lamp where the vest holds it.
const lens = { x: 0, y: 0, z: 0 }
const ahead = { x: 0, y: 0, z: -1 }, toLens = { x: 0, y: 0, z: 1 }
const lamp = (over: Partial<Lamp> = {}): Lamp =>
  ({ position: { x: 0.145, y: -0.21, z: -0.24 }, direction: ahead, angle: FLASHLIGHT.angle, level: 1, ...over })
const at = (distance: number, x = 0) => ({ x, y: 0, z: -distance })
const shine = (distance: number, over: Partial<Lamp> = {}, x = 0) => eyeShine(at(distance, x), toLens, lens, lamp(over))

// Bright down the hall, and gone before it can cover the painted eyes.
for (const d of [3, 5, 8, 11]) assert.ok(shine(d) > 0.25 * EYE_SHINE.peak, `${d} m reads`)
for (let d = 0.05; d < 25; d += 0.05) {
  const s = shine(d)
  assert.ok(Number.isFinite(s) && s >= 0 && s <= EYE_SHINE.peak, `${d} m stays in range`)
}
assert.equal(shine(EYE_SHINE.close.gone), 0)
assert.ok(shine(1.2) < shine(3))
assert.ok(shine(16) < shine(8), 'it fades with distance')

// It only comes back the way it went. The partner's lamp, across the hall, does nothing.
const across = { x: 1.6, y: -0.2, z: -0.2 }, eye = at(4)
const d = Math.hypot(eye.x - across.x, eye.y - across.y, eye.z - across.z)
const direction = { x: (eye.x - across.x) / d, y: (eye.y - across.y) / d, z: (eye.z - across.z) / d }
assert.ok(shine(4, { position: across, direction }) < 0.1 * shine(4))

// Out near the edge of the beam an eye still shows. Past the edge, or behind the lamp, it can't.
const edge = 6 * Math.tan(FLASHLIGHT.angle)
assert.ok(shine(6, {}, 0.7 * edge) > 0.1 * shine(6))
assert.equal(shine(6, {}, 1.2 * edge), 0)
assert.equal(shine(-3), 0)

// Turned away there is nothing to see, and it comes up smoothly on the way round.
let last = 0
for (let a = Math.PI; a >= 0; a -= 0.02) {
  const s = eyeShine(at(6), { x: Math.sin(a), y: 0, z: Math.cos(a) }, lens, lamp())
  if (a > Math.PI / 2) assert.equal(s, 0)
  assert.ok(s >= last - 1e-9 && s - last < 0.06 * EYE_SHINE.peak, 'no pop')
  last = s
}

// It follows the flashlight's output, and a lamp turned up can't pass the peak.
assert.equal(shine(6, { level: 0 }), 0)
assert.ok(Math.abs(shine(6, { level: 0.5 }) - 0.5 * shine(6)) < 1e-9)
assert.equal(shine(6, { level: 3 }), shine(6))
assert.equal(eyeShine(lens, toLens, lens, lamp()), 0, 'no division by zero')

// Goes out on death at the same rate whatever the frame rate, and comes back.
const after = (hz: number) => {
  let level = 1
  for (let i = 0; i < hz / 2; i++) level = advanceLife(level, false, 1 / hz)
  return level
}
assert.ok(after(60) < 0.05 && after(60) > 0)
assert.ok(Math.abs(after(30) - after(144)) < 1e-9)
assert.equal(advanceLife(0.4, true, 0), 0.4)
assert.ok(advanceLife(0, true, 1) > 0.99)
