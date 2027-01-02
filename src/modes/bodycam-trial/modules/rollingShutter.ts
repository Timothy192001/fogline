import * as THREE from 'three'
import type { BodycamAPI } from '../registry.ts'
import { averageTurn, rowSkew } from '../rollingShutter.ts'

/** Skews the camera's own axes for the draw alone. Whatever hangs from the
 * camera is skewed with it and cancels out, so the hall leans and the pistol,
 * which turns with the lens, does not. */
export function registerBodycamModule({ camera, field, reducedMotion, register }: BodycamAPI): void {
  if (reducedMotion || field) return
  const last = new THREE.Quaternion(), moved = new THREE.Quaternion()
  const skew = new THREE.Matrix4()
  let turn = { yaw: 0, pitch: 0 }
  let started = false, skewed = false, elapsed = 0

  function straighten() {
    if (!skewed) return
    skewed = false
    camera.matrixAutoUpdate = true
    camera.updateMatrixWorld()
  }

  register({
    // Before the draw, the lights and hands have already read the true pose.
    // After it, the tracking box has already followed the picture.
    order: 1000,
    onUpdate(dt) { elapsed = dt },
    onBeforeRender() {
      if (started && elapsed > 0) {
        moved.copy(last).invert().multiply(camera.quaternion)
        const rate = 2 * Math.sign(moved.w || 1) / elapsed // small angles
        turn = averageTurn(turn, { yaw: moved.y * rate, pitch: moved.x * rate }, elapsed)
      }
      last.copy(camera.quaternion)
      started = true
      const { lean, stretch } = rowSkew(turn, camera.fov)
      if (Math.abs(lean) + Math.abs(stretch) < 1e-4) return
      // The view is the inverse of the camera's matrix, so undo the skew here.
      skew.set(
        1, -lean / (1 + stretch), 0, 0,
        0, 1 / (1 + stretch), 0, 0,
        0, 0, 1, 0,
        0, 0, 0, 1)
      camera.updateMatrix()
      camera.matrix.multiply(skew)
      camera.matrixAutoUpdate = false
      camera.matrixWorldNeedsUpdate = true
      camera.updateMatrixWorld()
      skewed = true
    },
    onAfterRender: straighten,
    dispose: straighten,
  })
}
