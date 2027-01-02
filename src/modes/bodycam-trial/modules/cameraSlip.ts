import * as THREE from 'three'
import { layoutSleeve } from '../armSleeve.ts'
import { HAND, SLIP, advanceSlip, fumble, knock, land, makeSlip } from '../cameraSlip.ts'
import type { BodycamAPI } from '../registry.ts'
import { PISTOL_ROOT, SINGLE_PISTOL_ORDER, VIEWMODEL_GRIP, VIEWMODEL_ROOT } from './singlePistol.ts'
import { VIEWMODEL } from './weapon.ts'

/** Turns the lens about its own axis, so the shot still goes where the middle
 * of the picture points. The hands belong to the wearer and stay level. */
export function registerBodycamModule({ camera, state, reducedMotion, register }: BodycamAPI): void {
  const { player, weapon } = state
  const slip = makeSlip()
  const calm = reducedMotion ? 0.16 : 1
  const off = new AbortController(), { signal } = off
  const posed: THREE.Object3D[] = []
  const at = new THREE.Vector3(), turn = new THREE.Quaternion(), euler = new THREE.Euler()
  const place = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3()
  const glove = new THREE.Matrix4(), elbow = new THREE.Vector3()
  const wrist = { at: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), back: new THREE.Vector3() }

  const rigs = () => camera.children.filter(o => o.name === VIEWMODEL_ROOT || o.name === PISTOL_ROOT)

  function struck(event: Event) {
    if (player.down) return
    const { x, z, across } = (event as CustomEvent<{ x: number; z: number; across: number }>).detail
    const dx = player.position.x - x, dz = player.position.z - z, d = Math.hypot(dx, dz) || 1
    // The same way round as the wrench the chest camera gives this blow.
    knock(slip, -across * (dx * Math.sin(player.yaw) + dz * Math.cos(player.yaw)) / d, Math.random())
  }

  const crowded = () => state.zombies.some(({ alive, root }) => alive && root.visible &&
    Math.hypot(root.position.x - player.position.x, root.position.z - player.position.z) < SLIP.clear)

  /** Takes over a node's matrix for one draw. */
  function hold(node: THREE.Object3D) {
    node.matrixAutoUpdate = false
    posed.push(node)
    return node.matrix
  }
  function letGo() {
    for (const node of posed) node.matrixAutoUpdate = true
    posed.length = 0
  }

  register({
    order: -80, // on top of everything that poses the chest camera, before all that follows it
    onInit() {
      window.addEventListener('bodycam:struck', struck, { signal })
      window.addEventListener('bodycam:grounded', () => land(slip), { signal })
    },
    onUpdate(dt) {
      const busy = player.down || weapon.cooldown > 0 || weapon.reloadRemaining > 0 || player.speed > SLIP.steady
      advanceSlip(slip, !busy && !crowded(), Math.random(), dt)
      const roll = calm * slip.roll, shift = calm * fumble(slip)
      camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x + 0.012 * shift, -1.54, 1.54)
      camera.rotation.z += roll + 0.014 * shift
      camera.updateMatrixWorld()
      for (const rig of rigs()) rig.rotation.z = -roll
    },
    dispose() {
      off.abort()
      for (const rig of rigs()) rig.rotation.z = 0
    },
  })

  // Only the draw sees the hand leave the pistol. The weapon module lays both
  // hands out afresh on every update and never knows.
  register({
    order: SINGLE_PISTOL_ORDER + 3, // once every other pass has moved the grip
    onBeforeRender() {
      letGo() // a failed draw can skip onAfterRender
      if (reducedMotion || slip.reach <= 0) return
      const rig = camera.children.find(o => o.name === VIEWMODEL_ROOT)
      const grip = rig?.children.find(o => o.name === VIEWMODEL_GRIP)
      const hand = grip?.children.find(o => o.name === 'Left glove')
      const sleeve = rig?.children.filter(o => o.name === 'sleeve')[1] as THREE.Mesh | undefined // right, then left
      if (!rig?.visible || !grip || !hand || !sleeve) return

      if (grip.matrixAutoUpdate) grip.updateMatrix()
      hand.updateMatrix()
      glove.multiplyMatrices(grip.matrix, hand.matrix).decompose(place, rotation, scale)
      at.set(...HAND.at)
      turn.setFromEuler(euler.set(...HAND.turn))
      place.lerp(at, slip.reach)
      place.z -= HAND.out * 4 * slip.reach * (1 - slip.reach)
      glove.compose(place, rotation.slerp(turn, slip.reach), scale)
      hold(hand).copy(grip.matrix).invert().multiply(glove)

      // The cloth is laid out in the rig's space, from the glove to an elbow
      // that rides half the pistol's motion, as in modules/weapon.ts.
      glove.extractBasis(wrist.right, wrist.up, wrist.back)
      wrist.at.set(0, -0.002, VIEWMODEL.sleeveStart).applyMatrix4(glove)
      elbow.set(...VIEWMODEL.leftElbow).addScaledVector(grip.position, 0.5 * (1 - slip.reach))
      const { position, normal, fold } = sleeve.geometry.attributes as Record<string, THREE.BufferAttribute>
      layoutSleeve(wrist, elbow, position.array as Float32Array, normal.array as Float32Array, fold.array as Float32Array)
      position.needsUpdate = normal.needsUpdate = fold.needsUpdate = true
      hold(sleeve).identity()
    },
    onAfterRender: letGo,
    dispose: letGo,
  })
}
