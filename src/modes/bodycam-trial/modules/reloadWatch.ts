import * as THREE from 'three'
import { HALL } from '../asylum.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'
import { ReloadWatch } from '../reloadWatch.ts'

// partner.ts sets the housing this far along local +Z from the grip.
const gripOffset = 0.082

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  const watch = new ReloadWatch()
  const grip = new THREE.Vector3(), axis = new THREE.Vector3(), aim = new THREE.Vector3()
  const position = new THREE.Vector3(), rotation = new THREE.Quaternion()
  const swing = new THREE.Quaternion(), identity = new THREE.Quaternion()
  let hall: THREE.Object3D | undefined, beam: THREE.SpotLight | undefined
  let torch: THREE.Object3D | null = null
  let posed = false

  function measure({ lights }: BodycamState, from: 'lens' | 'grip') {
    if (!hall?.visible || hall.parent !== scene || !beam?.visible || !lights.includes(beam) ||
        !torch?.visible || torch.parent !== scene || beam.parent !== torch || beam.target.parent !== torch ||
        beam.intensity <= 0) return

    // Both groups are direct children of the scene. Aim low in the open
    // double doors so the pool picks up the bed rails beyond the threshold.
    if (hall.matrixAutoUpdate) hall.updateMatrix()
    aim.set(0, 1.05, HALL.far).applyMatrix4(hall.matrix)
    axis.set(0, 0, 1).applyQuaternion(torch.quaternion)
    grip.copy(torch.position).addScaledVector(axis, -gripOffset)
    // Test acquisition from the emitter, but solve the swing from the
    // pivot. Close to the doors the two angles differ appreciably.
    const offset = gripOffset + beam.position.z
    aim.sub(grip).addScaledVector(axis, -offset)
    const range = aim.length()
    if (range <= 0 || (beam.distance > 0 && range >= beam.distance)) return
    if (from === 'grip') aim.addScaledVector(axis, offset)
    aim.normalize()
    return axis.angleTo(aim)
  }

  function restore() {
    if (!posed || !torch) return
    posed = false
    torch.position.copy(position)
    torch.quaternion.copy(rotation)
    torch.updateMatrixWorld(true)
  }

  function clear() {
    restore()
    hall = beam = undefined
    torch = null
    watch.active = false
  }

  register({
    order: 16, // after the partner's wrist, before glare and the floor reflection
    onReload(state) {
      clear()
      const light = state.lights.find(o => o.name === 'Partner flashlight')
      if (!(light instanceof THREE.SpotLight)) return
      hall = scene.children.find(o => o.name === 'Asylum corridor' && o.visible)
      beam = light
      torch = beam.parent
      watch.begin(state, measure(state, 'lens'))
      if (!watch.active) clear()
    },
    onBeforeRender(state) {
      if (!watch.active || !torch) return
      const weight = watch.weight(state, measure(state, 'grip'))
      if (!watch.active) return clear()
      if (!weight) return

      // Rotate the whole assembly about the hand, including the spot's
      // target and the scattering discs. Never feed this back into patrol.
      position.copy(torch.position)
      rotation.copy(torch.quaternion)
      posed = true
      swing.setFromUnitVectors(axis, aim).slerp(identity, 1 - weight)
      torch.quaternion.premultiply(swing)
      torch.position.copy(grip).addScaledVector(axis.applyQuaternion(swing), gripOffset)
      torch.updateMatrixWorld(true)
    },
    onAfterRender: restore,
    dispose: clear,
  })
}
