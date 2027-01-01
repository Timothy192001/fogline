import assert from 'node:assert/strict'
import { applyLook, fireDrag } from './aimInput.ts'

// The first deliberate motion chooses the gesture. Keep the initial delta
// and apply each later delta just once, including a reversal across Fire.
for (const sign of [-1, 1]) {
  const move = fireDrag(100, 200, false)
  assert.equal(move(102, 205), undefined)
  assert.deepEqual(move(100 + 20 * sign, 203), { dx: 20 * sign, dy: 3 })
  assert.deepEqual(move(100 + 16 * sign, 270), { dx: -4 * sign, dy: 67 })
  assert.deepEqual(move(100, 200), { dx: -16 * sign, dy: -70 })
}
const up = fireDrag(50, 50, false)
assert.deepEqual(up(50, 38), { dx: 0, dy: -12 })
assert.deepEqual(up(50, 105), { dx: 0, dy: 67 })

// An intentional downward pull tolerates sideways drift, never looks,
// and can only reload once, even if the finger stays down.
for (const mouse of [false, true]) {
  const move = fireDrag(20, 15, mouse)
  assert.equal(move(23, 26), undefined)
  assert.equal(move(30, 63), undefined)
  assert.equal(move(30, 64), 'reload')
  assert.equal(move(100, 22), undefined)
  assert.equal(move(20, 120), undefined)
}
assert.equal(fireDrag(0, 0, true)(80, 0), undefined)

// Aim scales with viewport height and the user's controls, just as on
// the canvas. A collapsed canvas cannot put infinities in the camera.
const view = { yaw: 0, pitch: 0 }
applyLook(view, { sensitivity: 2, touchSensitivity: 0.5 }, 50, -25, 600)
assert.deepEqual(view, { yaw: -0.2, pitch: 0.1 })
applyLook(view, { invertY: true }, -25, -12.5, 300)
assert.deepEqual(view, { yaw: 0, pitch: 0 })
applyLook(view, {}, 100, -100, 0)
assert.deepEqual(view, { yaw: 0, pitch: 0 })
applyLook(view, {}, 0, 900, 300)
assert.equal(view.pitch, -1.48)
applyLook(view, {}, 0, -900, 300)
assert.equal(view.pitch, 1.48)

// The pointer-locked mouse keeps its original scale regardless of touch settings.
const mouse = { yaw: 0, pitch: 0 }
applyLook(mouse, { touchSensitivity: 3 }, 50, 25)
assert.ok(Math.abs(mouse.yaw + 0.11) < 1e-10 && Math.abs(mouse.pitch + 0.055) < 1e-10)
