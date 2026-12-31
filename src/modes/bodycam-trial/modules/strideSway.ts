import { fitFov } from '../../../engine/orient.ts'
import { CHEST_CAMERA, walkBob } from '../cameraMotion.ts'
import type { BodycamAPI } from '../registry.ts'

/** Fraction of the normal shoulder swing to take out. Sample the golden
 * angle once per left/right pair to vary the width without favouring a side.
 * The weight and its slope vanish at the crossing where the pair changes. */
export function swingReduction(distance: number) {
  const stride = distance / CHEST_CAMERA.strideLength
  const tighten = 0.12 * (1 - Math.cos(2.39996 * Math.floor(stride)))
  return tighten * Math.sin(2 * Math.PI * stride) ** 2
}

// Only the trial registers this adjustment. The trench shares the base camera.
export function registerBodycamModule({ camera, reducedMotion, state, register }: BodycamAPI) {
  if (reducedMotion) return
  let speed = state.player.speed
  register({
    order: -95, // after the fresh chest pose, before breathing and knockdowns
    onUpdate(dt, { player }) {
      // Match advanceCamera's speed envelope, including the last step at a wall.
      speed += (player.speed - speed) * (1 - Math.exp(-18 * dt))
      if (speed < 1e-5 || camera.fov !== fitFov(CHEST_CAMERA.fov, camera.aspect)) return
      const weight = swingReduction(player.stride)
      if (!weight) return
      const bob = walkBob(player.stride, speed)
      const yaw = camera.rotation.y - bob.yaw
      camera.position.x -= weight * bob.side * Math.cos(yaw)
      camera.position.z += weight * bob.side * Math.sin(yaw)
      camera.rotation.z -= weight * bob.roll
      camera.updateMatrixWorld()
    },
  })
}
