import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { buildHand, buildSleeve, type Kit } from '../../weaponModel.ts'
import { carbineMaterials } from './materials.ts'
import { carbineModel } from './model.ts'
import { carry, CarbineMotion, type State } from './motion.ts'
import { casePool } from './effects.ts'

// The support hand keeps a loose C grip that fits both the fore-end and
// magazine. Bake its finger pads with the glove for two calls in total.
function supportGlove(kit: Kit) {
  const { root } = buildHand(kit, 1, false, .72, .52)
  root.updateMatrixWorld(true)
  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>()
  root.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return
    const geometry = node.geometry as THREE.BufferGeometry
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    if (g !== geometry) geometry.dispose()
    const parts = batches.get(node.material) ?? []
    parts.push(g.applyMatrix4(node.matrixWorld))
    batches.set(node.material, parts)
  })
  root.clear()
  for (const [material, parts] of batches) {
    root.add(new THREE.Mesh(mergeGeometries(parts), material))
    parts.forEach(g => g.dispose())
  }
  return root
}

interface Options {
  camera: { aspect: number; fov: number }
  reducedMotion?: boolean
}

export function createCarbine(options: Options) {
  const root = new THREE.Group()
  root.name = 'Carbine viewmodel'
  root.visible = false
  // Scale the complete camera-space assembly about the lens to stay inside
  // collision clearance. All the mechanical motion stays in real metres.
  const rig = new THREE.Group()
  rig.scale.setScalar(.46)
  root.add(rig)
  const materials = carbineMaterials()
  const { kit } = materials
  const model = carbineModel(materials.metal)
  const { gun, mag } = model
  const old = mag.clone()
  const right = buildHand(kit, -1, false, .92, .6)
  // The trigger finger can straighten independently of the baked grip.
  const [knuckle, middle, tip] = right.index
  knuckle.position.set(-.03, .006, -.079)
  knuckle.scale.setScalar(.82)
  const left = supportGlove(kit)
  const sleeveR = buildSleeve(kit), sleeveL = buildSleeve(kit)
  const gripR = new THREE.Group(), gripL = new THREE.Group()
  gripR.name = 'GripRight'
  gripL.name = 'GripLeft'
  gripR.position.set(.031, -.013, .06)
  gripR.rotation.set(-.32, .12, -1.5)
  gripR.add(right.root)
  gripL.add(left)
  gun.add(gripR, gripL)
  rig.add(gun, old, sleeveR.mesh, sleeveL.mesh)
  old.visible = false

  const motion = new CarbineMotion()
  const brass = casePool(rig, kit.brass)
  const wrist = { at: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), back: new THREE.Vector3() }
  const frame = new THREE.Matrix4(), elbow = new THREE.Vector3()
  const carrier = new THREE.Object3D()
  carrier.position.fromArray(carry)
  carrier.rotation.set(carry[3], carry[4], carry[5])
  carrier.updateMatrix()
  const origin = new THREE.Vector3(), axis = new THREE.Vector3(), turn = new THREE.Quaternion()
  const temp = new THREE.Quaternion(), angles = new THREE.Euler(), scale = new THREE.Vector3()
  let pending = false, disposed = false

  function sleeve(hand: THREE.Group, arm: typeof sleeveR, side: number) {
    hand.updateMatrix()
    frame.multiplyMatrices(gun.matrix, hand.matrix).extractBasis(wrist.right, wrist.up, wrist.back)
    wrist.at.set(0, -.002, .014).applyMatrix4(frame)
    arm.lay(wrist, elbow.set(side * .34, -.32, -.18))
  }

  function magazines() {
    const { drop, hand, hold } = motion
    if (drop >= 0) {
      if (!old.visible) {
        // Capture the seat at release. First clear the well along its local
        // axis, then accelerate vertically and start tumbling.
        origin.set(0, 0, -.11).applyMatrix4(gun.matrix)
        turn.setFromEuler(angles.set(.11, 0, 0)).premultiply(gun.quaternion)
        axis.set(0, -1, 0).applyQuaternion(turn)
        old.children[0].visible = !motion.empty
      }
      const travel = .46 * drop + 4.905 * drop * drop
      const free = Math.max(0, travel - .052)
      old.position.copy(origin).addScaledVector(axis, travel - free)
      old.position.y -= free
      old.position.x -= free * .19
      old.quaternion.copy(turn).multiply(temp.setFromEuler(angles.set(-free, free * 1.35, free * .5)))
    }
    old.visible = drop >= 0
    const track = motion.mag
    mag.visible = motion.seated
    mag.position.set(track[0], track[1], track[2] - .11)
    mag.rotation.set(track[3], track[4], track[5])
    model.cartridge.visible = hold > 0
    gripL.position.fromArray(hand)
    gripL.rotation.set(hand[3], hand[4], hand[5])
    if (hold > 0) {
      mag.updateMatrix()
      frame.multiplyMatrices(mag.matrix, carrier.matrix).decompose(wrist.at, temp, scale)
      gripL.position.lerp(wrist.at, hold)
      gripL.quaternion.slerp(temp, hold)
    }
  }

  return {
    root,
    onShot(state: State) {
      if (!disposed && motion.fire(state)) pending = true
    },
    onReload(state: State) { if (!disposed) motion.reload(state) },
    update(dt: number, state: State, _action?: unknown) {
      if (disposed) return
      const { camera, reducedMotion } = options
      motion.update(dt, state, camera.aspect, camera.fov, !!reducedMotion)
      const p = motion.gun
      gun.position.set(p.x, p.y, p.z)
      gun.rotation.set(p.pitch, p.yaw, p.roll)
      gun.updateMatrix()
      model.bolt.position.z = .082 * motion.bolt
      model.handle.position.z = .071 * motion.handle
      model.release.position.x = -.003 * motion.release
      model.trigger.rotation.x = -.32 * motion.trigger
      const reach = motion.indexReach
      knuckle.rotation.x = -.30 - motion.trigger * .205 + .71 * reach - .05 * motion.release
      knuckle.rotation.y = -.025 + .515 * reach
      middle.rotation.x = -1.34 + 1.03 * reach
      tip.rotation.x = -1.24 + 1.12 * reach
      magazines()
      sleeve(gripR, sleeveR, 1)
      sleeve(gripL, sleeveL, -1)
      if (pending) {
        brass.eject(gun.matrix, model.port.position)
        pending = false
      }
      brass.update(dt)
      kit.look.glowPos.value.copy(model.muzzle.position).applyMatrix4(gun.matrix).multiplyScalar(rig.scale.x)
      kit.look.glow.value = Math.max(0, 1 - motion.shotAge / .081) ** 2 * (reducedMotion ? 1 : 6)
    },
    dispose() {
      if (disposed) return
      disposed = true
      root.removeFromParent()
      const geometries = new Set<THREE.BufferGeometry>()
      root.traverse(o => { if (o instanceof THREE.Mesh) geometries.add(o.geometry) })
      geometries.forEach(g => g.dispose())
      brass.dispose()
      materials.dispose()
    },
  }
}
