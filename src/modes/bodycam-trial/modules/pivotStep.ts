import * as THREE from 'three'
import { advancePivot, pivotPose, startPivot, type PivotStep } from '../pivotStep.ts'

// Structural subset of the trial registry, so this file builds without it.
interface PivotState { player: { yaw: number; speed: number; down: boolean } }

interface PivotHost {
  camera: THREE.PerspectiveCamera
  reducedMotion: boolean
  state: PivotState
  register(hooks: {
    order: number
    onInit(): void
    onUpdate(dt: number, state: PivotState): void
  }): void
}

/** Turning on the spot takes steps. Each landing goes out as
 * `bodycam:pivot-step`, for whatever makes the sound of it. */
export function registerBodycamModule({ camera, reducedMotion, state, register }: PivotHost): void {
  let pivot = startPivot(state.player.yaw)
  register({
    order: -95, // on the chest camera's pose, before the breath and any fall
    onInit() { pivot = startPivot(state.player.yaw) },
    onUpdate(dt, { player }) {
      if (player.down) {
        pivot = startPivot(player.yaw) // they get up facing somewhere else
        return
      }
      for (const detail of advancePivot(pivot, player.yaw, player.speed, dt)) {
        window.dispatchEvent(new CustomEvent<PivotStep>('bodycam:pivot-step', { detail }))
      }
      // The camera is posed afresh every frame, so none of this adds up.
      const pose = pivotPose(pivot, reducedMotion), { rotation, position } = camera
      position.x += pose.side * Math.cos(rotation.y)
      position.y += pose.up
      position.z -= pose.side * Math.sin(rotation.y)
      rotation.set(THREE.MathUtils.clamp(rotation.x + pose.pitch, -1.55, 1.55), rotation.y, rotation.z + pose.roll, 'YXZ')
      camera.updateMatrixWorld()
    },
  })
}
