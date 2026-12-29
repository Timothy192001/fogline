import * as THREE from 'three'
import { WEAPON } from '../../weaponAnim.ts'
import { gripBatches } from './batches.ts'
import { fallbackTrigger } from './models.ts'
import type { FireMotion } from './motion.ts'

/** Identify only the effects created by weapon.ts and discharge.ts. In
 * particular leave the shared point light, lamp halos and impact dust alone. */
export function legacyEffects(scene: THREE.Scene, view?: THREE.Object3D) {
  const objects: THREE.Object3D[] = []
  for (const child of scene.children) {
    if (child.name === 'Spent cases' || child.name === 'Gun smoke') objects.push(child)
    if (view && child instanceof THREE.Sprite && child.material.color.getHex() === 0x8f8c84
      && child.material.map?.image?.width === 64) objects.push(child)
  }
  if (view) {
    for (const node of view.children) {
      const shell = node.children[0]
      if (node.children.length === 1 && shell instanceof THREE.Mesh
        && shell.geometry instanceof THREE.CylinderGeometry && shell.geometry.parameters.openEnded
        && shell.geometry.parameters.height === 0.019) objects.push(node)
    }
    const pistol = view.getObjectByName('Pistol')
    for (const group of pistol?.children ?? []) {
      if (group.children.length === 4 && group.children.every(m => m instanceof THREE.Mesh
        && m.material.blending === THREE.AdditiveBlending && m.renderOrder === 10)) objects.push(group)
    }
  }
  return objects
}

export function connectRig(root: THREE.Object3D, preferred: boolean, low: boolean) {
  const slide = root.getObjectByName(preferred ? 'Slide' : 'Pistol slide')
  const grip = preferred ? root.getObjectByName('Grip') : slide?.parent
  if (!grip) return
  const gun = grip.getObjectByName('Pistol') ?? grip
  const blade = !preferred && !gun.getObjectByName('Trigger') ? fallbackTrigger() : undefined
  if (blade) gun.add(blade)
  const trigger = gun.children.find(o => o.name === 'Trigger' ||
    (o instanceof THREE.Group && o.position.y === -0.002 && o.position.z === -0.052))
  const batches = preferred && low ? gripBatches(grip) : undefined
  const muzzle = preferred ? new THREE.Vector3(0, 0.036, -0.161) : new THREE.Vector3(0, 19, -162)
  const port = preferred ? new THREE.Vector3(0.013, 0.048, -0.024) : new THREE.Vector3(15, 28, -52)
  const saved = new THREE.Vector3(), orientation = new THREE.Quaternion()
  const pivot = new THREE.Vector3(), turn = new THREE.Quaternion(), angles = new THREE.Euler()
  const size = new THREE.Vector3(), value = new THREE.Vector3()
  let travel = 0, pull = 0, applied = false
  return {
    visible(camera: THREE.Camera) {
      if (root.parent !== camera) return false
      for (let o: THREE.Object3D | null = gun; o; o = o.parent) {
        if (!o.visible) return false
        if (o === root) return true
      }
      return false
    },
    apply(motion: FireMotion, reload: boolean, hide: (node: THREE.Object3D) => void,
      at: THREE.Vector3, vent: THREE.Vector3, rotation: THREE.Quaternion) {
      saved.copy(root.position)
      orientation.copy(root.quaternion)
      travel = slide?.position.z ?? 0
      pull = trigger?.rotation.x ?? 0
      applied = true
      const k = motion.offset
      // Carry the sleeves around the same wrist pivot, leaving wall clearance
      // and any corrections to the grip by other modules intact.
      pivot.copy(grip.position).multiply(root.scale).applyQuaternion(orientation)
      turn.setFromEuler(angles.set(k.pitch, k.yaw, k.roll, 'YXZ'))
      root.quaternion.premultiply(turn)
      root.position.add(pivot).sub(pivot.applyQuaternion(turn))
      const unit = root.scale.x * (preferred ? 1 : 1000)
      root.position.y += k.y * unit
      root.position.z += k.z * unit
      if (!reload && slide) slide.position.z = motion.slide * (preferred ? WEAPON.slideTravel : 36)
      if (trigger) trigger.rotation.x = -0.39 * motion.trigger

      root.updateWorldMatrix(true, true)
      gun.matrixWorld.decompose(value, rotation, size)
      at.copy(muzzle).applyMatrix4(gun.matrixWorld)
      vent.copy(port)
      if (slide) vent.z += slide.position.z * 0.55
      vent.applyMatrix4(gun.matrixWorld)
      batches?.draw(hide)
      return size.x * (preferred ? 1 : 1000)
    },
    restore() {
      if (!applied) return
      applied = false
      root.position.copy(saved)
      root.quaternion.copy(orientation)
      if (slide) slide.position.z = travel
      if (trigger) trigger.rotation.x = pull
      batches?.restore()
      root.updateWorldMatrix(true, true)
    },
    dispose() {
      this.restore()
      batches?.dispose()
      blade?.removeFromParent()
      blade?.geometry.dispose()
      blade?.material.dispose()
    },
  }
}
