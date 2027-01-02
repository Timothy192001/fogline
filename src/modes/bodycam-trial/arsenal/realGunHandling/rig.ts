import * as THREE from 'three'
import { smooth, WEAPON } from '../../weaponAnim.ts'
import { SLEEVE, SLEEVE_VERTICES } from '../../armSleeve.ts'
import { makeGloves } from './gloves.ts'
import { makeMagazines, type Carrier } from './magazines.ts'
import type { Exchange, Handling } from './motion.ts'

/** Transfer a correction from one end of the existing sleeve, preserving
 * the opposite attachment, grain coordinates and fold shading. */
function makeSleeveCorrection(sleeve: THREE.Mesh, end: 'wrist' | 'elbow') {
  const original = sleeve.geometry
  if (original.attributes.position.count !== SLEEVE_VERTICES) return
  const cloth = original.clone()
  const p = original.attributes.position, n = original.attributes.normal
  const out = cloth.attributes.position, normal = cloth.attributes.normal
  const v = new THREE.Vector3(), transformed = new THREE.Vector3()
  const weight = new Float32Array(p.count)
  for (let i = 0; i < weight.length; i++) {
    const ring = Math.floor(i / (SLEEVE.sides + 1))
    // The six plain rings cover about as much cloth as all the fine
    // wrist folds. Spread the elbow correction over both sections.
    const along = Math.min(1, ring / SLEEVE.gatheredRings)
      + Math.max(0, ring - SLEEVE.gatheredRings) / SLEEVE.plainRings
    weight[i] = end === 'wrist'
      ? smooth(SLEEVE.gatheredRings, 3, ring)
      : smooth(0.25, 2, along)
  }
  return {
    move(delta: THREE.Matrix4, amount = 1) {
      for (let i = 0; i < p.count; i++) {
        const influence = weight[i] * amount
        v.fromBufferAttribute(p, i)
        v.lerp(transformed.copy(v).applyMatrix4(delta), influence)
        out.setXYZ(i, v.x, v.y, v.z)
        v.fromBufferAttribute(n, i)
        v.lerp(transformed.copy(v).transformDirection(delta), influence).normalize()
        normal.setXYZ(i, v.x, v.y, v.z)
      }
      out.needsUpdate = normal.needsUpdate = true
      cloth.attributes.fold.array.set(original.attributes.fold.array)
      cloth.attributes.fold.needsUpdate = true
      sleeve.geometry = cloth
    },
    restore() { sleeve.geometry = original },
    dispose() { cloth.dispose() },
  }
}

export function makeHandlingRig(scene: THREE.Scene, camera: THREE.PerspectiveCamera, root: THREE.Object3D) {
  const grip = root.getObjectByName('Grip')
  const left = grip?.getObjectByName('Left glove'), right = grip?.getObjectByName('Right glove')
  const seated = grip?.getObjectByName('Seated magazine')
  if (!grip || !left || !right || !seated) return
  const index = right.children.find(o => o instanceof THREE.Group && o.position.z < -0.07)
  const slide = grip.getObjectByName('Slide')
  const [firing, support] = root.children.filter(o => o.name === 'sleeve')
  const cuff = support instanceof THREE.Mesh ? makeSleeveCorrection(support, 'wrist') : undefined
  const elbow = firing instanceof THREE.Mesh ? makeSleeveCorrection(firing, 'elbow') : undefined
  const gloves = makeGloves(left, right)
  const magazines = makeMagazines(scene, seated)
  const candidates = [...gloves?.originals ?? [], ...magazines?.hidden ?? []]
  const hidden: THREE.Object3D[] = []
  const origin = new THREE.Vector3(), orientation = new THREE.Quaternion()
  const wrist = new THREE.Vector3(), rotation = new THREE.Quaternion()
  const magazine = new THREE.Matrix4(), delta = new THREE.Matrix4(), previous = new THREE.Matrix4()
  const axis = seated.matrix.clone()
  const inv = axis.clone().invert()
  const offset = new THREE.Vector3(), q = new THREE.Quaternion(), euler = new THREE.Euler(0, 0, 0, 'YXZ')
  const target = new THREE.Vector3(), unit = new THREE.Vector3(1, 1, 1)
  const carry = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.07, -0.21, 1.54))
    .setPosition(-0.029, -0.111, 0.044)
  let applied = false
  function restore() {
    if (!applied) return
    applied = false
    root.position.copy(origin)
    root.quaternion.copy(orientation)
    left!.position.copy(wrist)
    left!.quaternion.copy(rotation)
    seated!.matrix.copy(magazine)
    cuff?.restore()
    elbow?.restore()
    gloves?.restore()
    magazines?.restore()
    for (const o of hidden) o.visible = true
    hidden.length = 0
    root.updateMatrixWorld(true)
  }
  return {
    update(dt: number) { magazines?.update(dt) },
    draw(m: Handling, x: Exchange, released: boolean, player: Carrier) {
      if (!root.visible || !grip.visible || root.parent !== camera) return
      origin.copy(root.position)
      orientation.copy(root.quaternion)
      wrist.copy(left.position)
      rotation.copy(left.quaternion)
      magazine.copy(seated.matrix)
      applied = true
      for (const o of candidates) if (o.visible) {
        hidden.push(o)
        o.visible = false
      }
      // Rotate the entire hold about the web of the firing hand. This keeps
      // both sleeve hems attached, even as another module moves the root.
      const lift = x.lift
      const narrow = smooth(1.25, 0.46, camera.aspect)
      // Let the shooter see the mouth of the well as the new magazine
      // arrives. Unwind the wrists before reaching across the slide so
      // the support elbow stays below the lens on the overhand stroke.
      const feed = smooth(0.14, 0.32, x.u) * smooth(x.empty ? 0.61 : 0.78, x.empty ? 0.52 : 0.65, x.u)
      const over = x.empty ? smooth(0.55, 0.65, x.u) * smooth(0.91, 0.76, x.u) : 0
      q.setFromEuler(euler.set(m.pitch - 0.09 * lift, m.yaw + 0.55 * lift - 0.51 * over, m.cant - 0.09 * lift + 0.32 * over))
      offset.copy(grip.position).applyQuaternion(q)
      offset.sub(grip.position).negate().applyQuaternion(orientation)
      root.quaternion.multiply(q)
      root.position.add(offset)
      root.position.x += m.x + (0.068 - 0.032 * narrow) * lift - 0.03 * over
      root.position.y += m.y + 0.057 * lift + 0.023 * feed - 0.048 * over
      // Leave room below the well and behind the locked slide on wide lenses.
      root.position.z += m.z - (0.068 + 0.032 * narrow) * lift - 0.026 * narrow
      root.position.z -= (0.056 - 0.044 * narrow) * feed + 0.065 * over
      root.position.z -= Math.max(0, root.position.z + grip.position.z + camera.near + 0.138)
      // Turning the well toward the camera swings the firing elbow into
      // the wide lens. Keep the animator's elbow while the wrist turns.
      if (lift && elbow) {
        previous.compose(origin, orientation, root.scale)
        root.updateMatrix()
        delta.copy(root.matrix).invert().multiply(previous)
        elbow.move(delta, lift)
      }
      if (released) magazines?.drop(!x.empty, x.dropAge)
      if (x.carry || x.rack) {
        left.updateMatrix()
        previous.multiplyMatrices(grip.matrix, left.matrix).invert()
        if (x.carry) {
          // The base track contains a gun-space rake, but the host composes
          // it in magazine space. Project onto the well axis before contact.
          delta.multiplyMatrices(inv, magazine)
          delta.decompose(offset, q, unit)
          const length = offset.length()
          offset.lerp(target.set(0, -length, 0), x.guide)
          q.slerp(identity, x.guide)
          seated.matrix.multiplyMatrices(axis, delta.compose(offset, q, unit))
          delta.multiplyMatrices(seated.matrix, carry).decompose(target, q, unit)
          target.y += 0.005 * x.pressure
          left.position.lerp(target, x.carry)
          left.quaternion.slerp(q, x.carry)
        } else {
          // A locked slide has only the last few mm of travel remaining.
          // Keep the palm on the rear serrations until the animator lets go.
          const pull = Math.max(0, (slide?.position.z ?? 0) - WEAPON.slideLock * WEAPON.slideTravel)
          left.position.lerp(target.set(-0.061, 0.071, 0.029 + pull), x.rack)
        }
        left.updateMatrix()
        cuff?.move(delta.multiplyMatrices(grip.matrix, left.matrix).multiply(previous))
      }
      const pull = index ? THREE.MathUtils.clamp((-index.rotation.x / 1.5 - 0.32) / 0.22, 0, 1) : 0
      gloves?.pose(x, pull)
      magazines?.draw(camera, player)
      root.updateMatrixWorld(true)
    },
    restore,
    dispose() {
      restore()
      cuff?.dispose()
      elbow?.dispose()
      gloves?.dispose()
      magazines?.dispose()
    },
  }
}
const identity = new THREE.Quaternion()
