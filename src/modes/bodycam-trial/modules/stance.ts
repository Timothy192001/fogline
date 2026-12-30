import type * as THREE from 'three'
import { makeDip } from '../stance.ts'

// Structural subset of the trial registry, so this file builds without it.
interface StanceState { player: { height: number } }
interface StanceHost {
  camera: THREE.PerspectiveCamera
  reducedMotion: boolean
  state: StanceState
  register(hooks: { order: number; onUpdate(dt: number, state: StanceState): void }): void
}

export function registerBodycamModule({ camera, reducedMotion, state, register }: StanceHost): void {
  const dip = makeDip(state.player.height)
  register({
    // After the chest camera, which already stands at the new height, and
    // before the reload, a fall and everything that follows the lens.
    order: -95,
    onUpdate(dt, { player }) {
      const { up, pitch } = dip(player.height, dt, reducedMotion)
      if (!up && !pitch) return
      camera.position.y += up
      camera.rotation.x = Math.max(-1.54, Math.min(1.54, camera.rotation.x + pitch))
      camera.updateMatrixWorld()
    },
  })
}
