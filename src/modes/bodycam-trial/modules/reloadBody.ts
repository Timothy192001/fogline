import type * as THREE from 'three'
import { findRigs } from './singlePistol.ts'
import type { Magazine } from '../pistolMotion.ts'
import { reloadBody } from '../reloadBody.ts'

// Structural subset of the trial registry, so this file builds without it.
interface ReloadHost {
  camera: THREE.PerspectiveCamera
  reducedMotion: boolean
  register(hooks: {
    order: number
    onReload(): void
    onUpdate(dt: number, state: { weapon: Magazine }): void
  }): void
}

export function registerBodycamModule({ camera, reducedMotion, register }: ReloadHost): void {
  let viewmodel = false
  register({
    // After the chest camera, which sets the pose afresh each frame, and before
    // the pistol, light, tracker and microphone, which all follow it. The
    // player's own aim is never touched.
    order: -90,
    onReload() {
      viewmodel = !!findRigs(camera).viewmodel
    },
    onUpdate(_dt, { weapon }) {
      if (!(weapon.reloadRemaining > 0)) return
      const p = reloadBody(weapon, reducedMotion, viewmodel)
      const { position, rotation } = camera
      const sin = Math.sin(rotation.y), cos = Math.cos(rotation.y)
      position.x += p.side * cos - p.forward * sin
      position.y += p.up
      position.z -= p.side * sin + p.forward * cos
      rotation.x = Math.max(-1.54, Math.min(1.54, rotation.x + p.pitch))
      rotation.y += p.yaw
      rotation.z += p.roll
      camera.updateMatrixWorld()
    },
  })
}
