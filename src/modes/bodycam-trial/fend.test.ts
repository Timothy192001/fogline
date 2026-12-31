import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FEND, bulge, easeFend, palmDepth, palmSpot, pickThreat } from './fend.ts'
import { FendRig } from './fendRig.ts'

// Only a zombie in reach and in front, and the hand stays with the one it has.
assert.equal(pickThreat([], -1), -1)
assert.equal(pickThreat([{ distance: 2, facing: 1 }, { distance: 0.72, facing: -1 }], -1), -1)
assert.equal(pickThreat([{ distance: 0.9, facing: 1 }, { distance: 0.72, facing: 0.9 }], -1), 1)
assert.equal(pickThreat([{ distance: 1.1, facing: 1 }, { distance: 0.72, facing: 0.9 }], 0), 0)
assert.equal(pickThreat([{ distance: FEND.far, facing: 1 }, { distance: 0.72, facing: 0.9 }], 0), 1)

// The same reach at any frame rate, and a reload gets the hand back quickest.
for (const hz of [30, 144]) {
  let amount = 0
  for (let i = 0; i < hz / 6; i++) amount = easeFend(amount, true, false, 1 / hz)
  assert.ok(Math.abs(amount - easeFend(0, true, false, 1 / 6)) < 1e-9)
}
assert.equal(easeFend(0.4, true, false, 0), 0.4)
assert.ok(easeFend(1, false, true, 0.1) < 0.1 && easeFend(1, false, true, 0.1) < easeFend(1, false, false, 0.1))
assert.equal(easeFend(0.001, false, false, 0.1), 0)

// Beside the pistol, off the lens, and no further than an arm.
for (let i = 0; i < 400; i++) {
  const at = (n: number) => Math.sin(i * n) * 0.9
  const [x, y] = palmSpot(at(1.3), at(2.1)), z = palmDepth(x, y, at(3.7))
  const range = Math.hypot(x, y, z)
  assert.ok(x <= FEND.side[1] && z < 0)
  assert.ok(range >= FEND.close - 1e-9 && range <= FEND.reach + 1e-9, `${range}`)
}
// The hand goes on top of whatever is under it, and ignores the rest.
assert.equal(bulge([], 0, 0, -0.6), FEND.skin)
assert.ok(Math.abs(bulge([0, 0, -0.5, 0.02, 0.05, -0.42, 0.3, 0, -0.1], 0, 0, -0.6) - 0.18) < 1e-9)
assert.equal(bulge([0, 0, -0.9], 0, 0, -0.6), 0)

// The rig: a stand-in body, facing a wearer at the origin who looks down -Z.
function body(z: number) {
  const root = new THREE.Group()
  root.position.set(0, 0, z)
  for (const [name, x] of [['neck_01', 0], ['upperarm_r', -0.18]] as const) {
    const bone = new THREE.Bone()
    bone.name = name
    bone.position.set(x, 1.45, 0)
    root.add(bone)
  }
  return { root, alive: true }
}
const camera = new THREE.PerspectiveCamera()
camera.position.set(0, 1.46, 0)
camera.updateMatrixWorld()
const zombie = body(-0.72)
const state = { time: 0, player: { position: new THREE.Vector3(), down: false }, zombies: [zombie] }
const run = (rig: FendRig, seconds: number, reloading = false) => {
  for (let i = 0; i < seconds * 60; i++) rig.update(1 / 60, camera, state, reloading, true)
  return rig.amount
}
const rig = new FendRig()
assert.ok(run(rig, 0.5) > 0.99)
const palm = new THREE.Vector3(0, -1, 0).applyQuaternion(rig.quaternion)
assert.ok(palm.z < -0.85, 'the palm faces the zombie')
assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(rig.quaternion).y > 0.8, 'fingers up')
assert.ok(rig.position.z < -0.3 && rig.position.x < 0)
// Laid in the pistol's space, wherever the pistol is, the glove ends up there.
const pistol = new THREE.Group(), glove = new THREE.Group()
pistol.position.set(0.02, -0.2, -0.3)
pistol.rotation.set(0.1, 0.2, -0.3)
pistol.add(glove)
pistol.updateMatrixWorld()
rig.lay({ root: glove, pose() {} }, pistol, 0.8, 0.6)
assert.ok(glove.getWorldPosition(new THREE.Vector3()).distanceTo(rig.position) < 0.01)
assert.ok(run(rig, 0.25, true) < 0.01, 'both hands for a reload')
run(rig, 0.5)
zombie.alive = false
const last = rig.position.clone()
zombie.root.position.y = -1
assert.ok(run(rig, 0.1) < 0.6)
assert.ok(rig.position.equals(last), 'it does not chase a body down')
assert.equal(run(rig, 1), 0)
zombie.alive = true
zombie.root.position.set(0, 0, -0.72)
state.player.down = true
assert.equal(run(rig, 0.5), 0)
state.player.down = false
zombie.root.position.z = 0.72
assert.equal(run(rig, 0.5), 0, 'not behind the wearer')
// Without the trial's zombies the viewmodel is left alone.
assert.equal(new FendRig().update(0.1, camera, { player: {} }, false), 0)
