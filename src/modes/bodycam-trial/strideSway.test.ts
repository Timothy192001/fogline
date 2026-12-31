import assert from 'node:assert/strict'
import { CHEST_CAMERA as C, advanceCamera, cameraPose, startCamera, walkBob } from './cameraMotion.ts'
import { registerBodycamModule, swingReduction } from './modules/strideSway.ts'
import type { BodycamAPI, BodycamModule } from './registry.ts'

const weight = (stride: number) => swingReduction(stride * C.strideLength)
const close = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-9, `${x} != ${y}`)

// Both shoulders share a width. A new pair starts without a position or velocity jump.
const peaks = []
for (let n = 0; n < 32; n++) {
  peaks.push(weight(n + 0.25))
  for (let i = 0; i < 32; i++) {
    const x = n + i / 64
    close(weight(x), weight(x + 0.5))
    assert.ok(weight(x) >= 0 && weight(x) <= 0.24)
  }
  close(weight(n), 0)
  for (const h of [-1e-6, 1e-6]) assert.ok(Math.abs(weight(n + h) / h) < 1e-5)
}
assert.ok(Math.max(...peaks) - Math.min(...peaks) > 0.22)

// Feed the actual hook a fresh shared camera pose every frame, including a
// hard stop. Narrow only lateral travel and roll, in the wearer's own axes.
for (const fps of [15, 60, 144]) for (const reducedMotion of [false, true]) {
  const player = { speed: 0, stride: 0, yaw: 1.2, pitch: -0.2 }
  const camera = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
    aspect: 1, fov: C.fov, updateMatrixWorld() {} }
  let hook: BodycamModule = {}
  const state = { player } as BodycamAPI['state']
  registerBodycamModule({ camera, state, reducedMotion, register(m: BodycamModule) { hook = m } } as BodycamAPI)
  let motion = startCamera(player)
  for (let i = 0; i < 4 * fps; i++) {
    player.speed = i < fps ? C.walkSpeed : i < 3 * fps ? 3.6 : 0
    player.stride += player.speed / fps
    motion = advanceCamera(motion, player, 1 / fps)
    const p = cameraPose(motion, player.stride, reducedMotion)
    camera.position = { x: p.x, y: p.y, z: p.z }
    camera.rotation = { x: p.pitch, y: p.yaw, z: p.roll }
    hook.onUpdate?.(1 / fps, state)
    const bob = walkBob(player.stride, motion.speed)
    const w = reducedMotion || motion.speed < 1e-5 ? 0 : swingReduction(player.stride)
    close(camera.position.x, p.x - w * bob.side * Math.cos(player.yaw))
    close(camera.position.z, p.z + w * bob.side * Math.sin(player.yaw))
    close(camera.rotation.z, p.roll - w * bob.roll)
    close(camera.position.y, p.y)
    close(camera.rotation.x, p.pitch)
    close(camera.rotation.y, p.yaw)
  }
}
