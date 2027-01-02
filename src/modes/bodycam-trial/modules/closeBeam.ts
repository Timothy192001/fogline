import * as THREE from 'three'
import { CONVERGENCE_RANGE, REST_AIM, closeBeamAim, wallReach, viewedDepth } from '../closeBeam.ts'
import type { BodycamAPI } from '../registry.ts'

const sampleInterval = 1 / 20

/** Both versions of the hall put their static batches directly under a
 * named group. The scaffold stays in the scene, hidden, after streaming. */
function visibleHall(object: THREE.Object3D) {
  return object.visible && (object.name === 'Asylum corridor' || object.name === 'Trial corridor')
}

function corridorProbe() {
  const caster = new THREE.Raycaster(undefined, undefined, 0, CONVERGENCE_RANGE)
  const hits: THREE.Intersection[] = []
  const surfaces: THREE.Mesh[] = []
  let hall: THREE.Object3D | undefined
  let sampledAt = -Infinity

  return (root: THREE.Object3D, camera: THREE.PerspectiveCamera, time: number) => {
    const { origin, direction } = caster.ray
    camera.getWorldDirection(direction)
    origin.setFromMatrixPosition(camera.matrixWorld)
    if (hall !== root || time < sampledAt || time - sampledAt >= sampleInterval) {
      hall = root
      sampledAt = time
      surfaces.length = hits.length = 0
      root.updateWorldMatrix(true, true)
      for (const child of root.children) {
        if (child.visible && child instanceof THREE.Mesh) surfaces.push(child)
      }
      caster.intersectObjects(surfaces, false, hits)
    }
    const hit = hits[0]
    if (!hit || !hit.object.visible || hit.object.parent !== root) return

    return viewedDepth(origin, direction, hit.point)
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  const probe = corridorProbe()
  const mount = new THREE.Vector3()
  const rest = new THREE.Vector3()
  const near = new THREE.Vector3()
  const direction = new THREE.Vector3()
  const forward = new THREE.Vector3(0, 0, -1)
  const correction = new THREE.Quaternion()

  register({
    order: 41,
    onBeforeRender({ camera, lights, time }) {
      const beam = lights.find(light => light.name === 'Body flashlight')
      if (!(beam instanceof THREE.SpotLight) || !beam.visible || beam.intensity <= 0 ||
          beam.parent !== scene || beam.target.parent !== scene) return
      const hall = scene.children.find(visibleHall)
      if (!hall) return

      const depth = probe(hall, camera, time)
      const reach = wallReach(depth)
      mount.copy(beam.position).applyMatrix4(camera.matrixWorldInverse).multiplyScalar(reach)
      const aim = closeBeamAim(mount, depth)
      if (!aim) return

      // Lighting rewrites the unit target each frame from its own lag
      // history. Rotate that vector by the change in resting aim so its
      // angular error survives, even during a banked turn.
      rest.copy(REST_AIM).transformDirection(camera.matrixWorld)
      near.copy(aim).transformDirection(camera.matrixWorld)
      correction.setFromUnitVectors(rest, near)
      direction.subVectors(beam.target.position, beam.position).applyQuaternion(correction)
      if (reach < 1) beam.position.copy(mount).applyMatrix4(camera.matrixWorld)
      beam.target.position.copy(beam.position).add(direction)

      const haze = scene.children.find(child => child.name === 'Flashlight haze')
      haze?.position.copy(beam.position)
      haze?.quaternion.setFromUnitVectors(forward, direction.normalize())
    },
  })
}
