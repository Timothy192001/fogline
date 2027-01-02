import assert from 'node:assert/strict'
import { footfalls } from './foley.ts'
import { confineStep, FOOTPRINT } from './hallMotion.ts'

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`)

// Replay a constant input, including frames pushing against the wall.
function walk(x: number, z: number, vx: number, vz: number, frames: number) {
  const p = { x, z }, dt = 0.075 / frames
  let stride = 0
  for (let i = 0; i < frames; i++) {
    p.x += vx * dt
    p.z += vz * dt
    stride += confineStep(p, { x: vx, z: vz }, dt) ?? Math.hypot(vx, vz) * dt
  }
  return stride
}

const { x, far, near: end } = FOOTPRINT
for (const frames of [1, 2, 5, 11]) {
  // A boot lands at 0.675 m, just before hitting the side wall.
  const distance = walk(x - 0.16, 0, 3.6, 0, frames)
  near(distance, 0.16)
  assert.deepEqual(footfalls(0.55, 0.55 + distance), [0])
  near(walk(x, 0, 3.6, 0, frames), 0)
  near(walk(-x, end, -2, 2, frames), 0)
  near(walk(-x, 0, -2, -2, frames), 0.15)
  // 20 ms diagonal, then 55 ms sliding or 30 ms before a second wall.
  const diagonal = Math.hypot(2, 1) * 0.02
  near(walk(-x + 0.04, 0, -2, 1, frames), diagonal + 0.055)
  near(walk(x - 0.04, far + 0.05, 2, -1, frames), diagonal + 0.03)
  near(walk(x - 0.05, end - 0.04, 1, 2, frames), diagonal + 0.03)
}

const velocity = { x: 2, z: -1 }
assert.equal(confineStep({ x: 0, z: 0 }, velocity, 0.075), undefined)
assert.equal(confineStep({ x: x + 0.1, z: 0 }, velocity, 0), 0)
assert.deepEqual(velocity, { x: 0, z: -1 })
