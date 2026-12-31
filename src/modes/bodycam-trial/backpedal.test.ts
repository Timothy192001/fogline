import assert from 'node:assert/strict'
import { cameraPose, CHEST_CAMERA, startCamera } from './cameraMotion.ts'
import { registerBodycamModule } from './modules/backpedal.ts'
import type { BodycamAPI, BodycamModule, BodycamState } from './registry.ts'

const { walkSpeed: walk, strideLength } = CHEST_CAMERA
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`)

function mount(reducedMotion = false, fov: number = CHEST_CAMERA.fov) {
  const camera = {
    fov, aspect: 16 / 9, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
    updateMatrixWorld() {},
  }
  let hooks: BodycamModule | undefined
  registerBodycamModule({ camera, reducedMotion, register(m: BodycamModule) { hooks = m } } as BodycamAPI)
  return (dt: number, back: number, stride = 0, yaw = 0, across = 0, down = false) => {
    const c = Math.cos(yaw), s = Math.sin(yaw)
    const velocity = { x: across * c + back * s, z: back * c - across * s }
    const player = { yaw, pitch: 0, speed: Math.hypot(back, across), velocity, stride, down }
    const pose = cameraPose(startCamera(player), stride, reducedMotion)
    camera.position = { x: pose.x, y: pose.y, z: pose.z }
    camera.rotation = { x: pose.pitch, y: pose.yaw, z: pose.roll }
    hooks?.onUpdate?.(dt, { player } as BodycamState)
    assert.equal(camera.rotation.x, pose.pitch)
    assert.equal(camera.rotation.y, pose.yaw)
    assert.equal(player.stride, stride)
    const dx = camera.position.x - pose.x, dz = camera.position.z - pose.z
    return {
      side: dx * Math.cos(pose.yaw) - dz * Math.sin(pose.yaw),
      forward: -dx * Math.sin(pose.yaw) - dz * Math.cos(pose.yaw),
      up: camera.position.y - pose.y, roll: camera.rotation.z - pose.roll,
    }
  }
}

const still = (offset: ReturnType<ReturnType<typeof mount>>) => {
  for (const v of Object.values(offset)) near(v, 0)
}
still(mount(true)(1, walk))
still(mount(false, 68)(1, walk))
for (const yaw of [0, Math.PI / 2, -2.8]) {
  const step = mount()
  still(step(1, -walk, 0, yaw))
  still(step(1, 0, 0, yaw, walk))
  const start = step(2, walk, 0, yaw)
  near(start.forward, -0.024)
  const left = step(0, walk, strideLength / 4, yaw)
  const right = step(0, walk, 3 * strideLength / 4, yaw)
  near(left.side, -0.061 * 0.3)
  near(left.side, -right.side)
  near(left.roll, -right.roll)
  near(left.forward, -start.forward)
  near(left.up, right.up)
  still(step(1, walk, 0, yaw, 0, true))
}

// Easing follows elapsed time through starts, reversals and a wall stop.
const run = (hz: number) => {
  const step = mount()
  let y = 0
  for (let i = 0; i < hz / 5; i++) y = step(1 / hz, walk).up
  assert.ok(y < -0.04 && y > -0.05)
  assert.ok(step(1 / hz, -walk).up < 0)
  still(step(1, 0))
  return y
}
near(run(15), run(120))
