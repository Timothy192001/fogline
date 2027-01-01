import * as THREE from 'three'
import { BODY } from './modules/zombies.ts'
import { TRUNK, vestStops } from './partnerVest.ts'
import type { BodycamState } from './registry.ts'
import type { Capsule, Vec } from './zombieBrain.ts'

const a = new THREE.Vector3(), b = new THREE.Vector3()

function capsules(root: THREE.Object3D, parts: typeof BODY): Capsule[] {
  root.updateWorldMatrix(true, true)
  return parts.flatMap(([from, to, radius, part]) => {
    const start = root.getObjectByName(from), end = root.getObjectByName(to)
    if (!start || !end) return []
    start.getWorldPosition(a)
    end.getWorldPosition(b)
    if (part === 'head') b.addScaledVector(a.sub(b).normalize(), -0.09)
    start.getWorldPosition(a)
    return [{ a: a.toArray(), b: b.toArray(), radius, part }]
  })
}

/** Where a round fired now, down the centre of the lens, strikes the partner.
 * Undefined if it misses them, or a zombie or the hall is in the way. */
export function partnerShot(scene: THREE.Scene, camera: THREE.Camera, partner: THREE.Object3D, zombies: BodycamState['zombies']) {
  camera.updateWorldMatrix(true, false)
  const from = camera.getWorldPosition(new THREE.Vector3()), way = camera.getWorldDirection(new THREE.Vector3())
  const distance = vestStops(from.toArray() as unknown as Vec, way.toArray() as unknown as Vec, capsules(partner, TRUNK),
    () => zombies.flatMap(({ root, alive }) => alive && root.visible ? capsules(root, BODY) : []))
  if (distance === null) return
  // Only now is it worth asking about pillars and door frames.
  const hall = scene.children.find(o => o.visible && o.name === 'Asylum corridor')
    ?? scene.children.find(o => o.visible && o.name === 'Trial corridor')
  if (hall && new THREE.Raycaster(from, way, 0, distance).intersectObjects(hall.children, false).length) return
  return { at: from.addScaledVector(way, distance), way }
}
