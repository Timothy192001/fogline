import assert from 'node:assert/strict'
import type { BodycamAPI, BodycamModule, BodycamState } from './registry.ts'
import { registerBodycamModule } from './modules/runPosture.ts'

function wearer(reducedMotion = false) {
  const position = { x: 0, y: 0, z: 0 }, rotation = { x: 0 }
  const camera = { position, rotation, updateMatrixWorld() {} }
  let update: BodycamModule['onUpdate']
  registerBodycamModule({ camera, reducedMotion, register(hooks: BodycamModule) {
    update = hooks.onUpdate
  } } as unknown as BodycamAPI)
  return (dt: number, x: number, z: number, yaw = 0, pitch = 0, down = false) => {
    // The host poses the camera afresh each frame.
    position.x = position.z = 0
    position.y = 1.46
    rotation.x = pitch
    const player = { velocity: { x, z }, speed: Math.hypot(x, z), yaw, down }
    update?.(dt, { player } as BodycamState)
    return { ...position, pitch: rotation.x }
  }
}
const rest = { x: 0, y: 1.46, z: 0, pitch: 0 }
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, `${a} vs ${b}`)
for (const [x, z] of [[0, 0], [0, -1.85], [3.6, 0], [0, 3.6]]) {
  assert.deepEqual(wearer()(1, x, z), rest)
}
assert.deepEqual(wearer(true)(1, 0, -3.6), rest)

for (const hz of [15, 30, 60, 120, 240]) {
  const dt = 1 / hz, step = wearer()
  let pose = rest
  for (let i = 0; i < hz; i++) {
    const next = step(dt, 0, -3.6)
    assert.ok(next.y <= pose.y && next.z <= pose.z)
    pose = next
    if (i + 1 === hz / 5) near(pose.y, 1.46 - 0.07 * (1 - 3.8 * Math.exp(-2.8)))
  }
  assert.ok(Math.abs(pose.y - 1.39) < 0.001 && Math.abs(pose.z + 0.06) < 0.001)
  assert.ok(pose.pitch < -0.034 && pose.pitch >= -0.035)
  // The torso cannot flip to the other side on a one-frame reversal.
  const flick = step(dt, 0, 3.6, Math.PI, -1.53)
  assert.ok(flick.z < 0 && flick.pitch === -1.54)
  for (let i = 0; i < 2 * hz; i++) pose = step(dt, 0, 0)
  assert.deepEqual(pose, rest)
}

const diagonal = wearer()(1, 3.6 / Math.SQRT2, -3.6 / Math.SQRT2)
near(diagonal.x, -diagonal.z)
near(diagonal.y, wearer()(1, -3.6, 0, Math.PI / 2).y)
assert.deepEqual(wearer()(1, 0, -3.6, 0, 0, true), rest)
