import { fitFov } from '../../../engine/orient.ts'
import { CHEST_CAMERA, walkBob } from '../cameraMotion.ts'
import type { BodycamAPI } from '../registry.ts'

/** Backing away, the wearer keeps the knees bent and the shoulders quieter.
 * Shape the existing stride without moving the feet or changing aim. */
export function registerBodycamModule({ camera, reducedMotion, register }: BodycamAPI) {
  if (reducedMotion) return
  let retreat = 0
  register({
    order: -99, // after the chest mount, before breath, falls and the light
    onUpdate(dt, { player }) {
      // The host restores the narrower field of view if the mount is absent.
      if (camera.fov !== fitFov(CHEST_CAMERA.fov, camera.aspect)) return
      // Use travel after wall contact, projected onto the wearer's back.
      // Camera roll, torso lag and recoil must not feed back into the gait.
      const { velocity, yaw, stride } = player
      const back = velocity.x * Math.sin(yaw) + velocity.z * Math.cos(yaw)
      const target = player.down ? 0 : Math.max(0, back)
      retreat += (target - retreat) * (1 - Math.exp(-12 * dt))
      if (retreat < 0.001) return

      const bob = walkBob(stride, retreat)
      const side = -0.3 * bob.side
      // Cancel the forward step and rock back at half its amplitude.
      const forward = -1.5 * bob.forward
      const sin = Math.sin(camera.rotation.y), cos = Math.cos(camera.rotation.y)
      camera.position.x += side * cos - forward * sin
      camera.position.z -= side * sin + forward * cos
      camera.position.y -= 0.045 * Math.min(1, retreat / CHEST_CAMERA.walkSpeed) + 0.35 * bob.up
      camera.rotation.z -= 0.3 * bob.roll
      camera.updateMatrixWorld()
    },
  })
}
