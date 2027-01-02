import assert from 'node:assert/strict'
import { CHEST_CAMERA, advanceCamera, cameraPose, startCamera, strikeCamera } from './cameraMotion.ts'
import { handImpulse, handOffset } from './handInertia.ts'

const player = { position: { x: 1, z: -3 }, yaw: 0, pitch: 0, speed: 0, stride: 0 }
const front = { x: 1, z: -4, across: 1 }
const a = handImpulse(0, player, front)
const b = handImpulse(0, player, { ...front, across: -1 })
const peak = CHEST_CAMERA.blowAttack
const offset = handOffset([a], peak)
const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-9, x + ' vs ' + y)

// At impact the grip holds its world heading better than a pistol rigidly
// attached to the camera. Check the actual camera pose at several frame rates.
for (const fps of [15, 30, 60, 144]) {
  let camera = strikeCamera(startCamera(player), 0, 1, 1)
  let strongest = 0
  for (let i = 1; i <= fps; i++) {
    camera = advanceCamera(camera, player, 1 / fps)
    const view = cameraPose(camera, 0, false)
    const hands = handOffset([a], i / fps)
    if (i / fps < 0.08) {
      assert.ok(Math.abs(view.yaw + hands.yaw) < Math.abs(view.yaw))
      const error = Math.hypot(view.pitch + hands.pitch, view.yaw + hands.yaw)
      assert.ok(error < Math.hypot(view.pitch, view.yaw))
      assert.ok(Math.abs(view.roll + hands.roll) < Math.abs(view.roll))
    }
    strongest = Math.max(strongest, hands.yaw)
  }
  assert.ok(strongest > 0.07 && strongest < 0.11)
}

// Opposing arms mirror the twist. A rear blow reverses pitch, a flank
// pushes the grip sideways. Looking down the other end gives the same result.
const other = handOffset([b], peak)
near(other.pitch, offset.pitch)
near(other.yaw, -offset.yaw)
near(other.roll, -offset.roll)
const behind = { ...front, z: -2 }
near(handImpulse(0, player, behind).pitch, -a.pitch)
const turned = handImpulse(0, { ...player, yaw: Math.PI }, behind)
near(turned.pitch, a.pitch)
near(turned.yaw, a.yaw)
const flank = handImpulse(0, player, { x: 0, z: -3, across: 1 })
assert.ok(flank.yaw > 0)
near(flank.pitch, 0)
near(flank.roll, 0)

// Cross the resting pose once, then settle. Simultaneous blows stay bounded.
const rest = { pitch: 0, yaw: 0, roll: 0 }
assert.deepEqual(handOffset([a], 0), rest)
assert.ok(handOffset([a], 0.23).yaw < 0)
assert.deepEqual(handOffset([a], CHEST_CAMERA.blowRecovery), rest)
assert.deepEqual(handOffset([handImpulse(0, player, { ...front, z: -3 })], peak), rest)
near(handOffset([a, b], peak).yaw, 0)
for (let i = 0; i <= 700; i++) {
  const { pitch, yaw, roll } = handOffset([a, a, a], i / 1000)
  assert.ok(Math.hypot(pitch, yaw, roll) <= 0.180001)
}
