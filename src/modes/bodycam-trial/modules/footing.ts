import { MathUtils } from 'three'
import { footingPose, startFooting, tread } from '../footing.ts'
import type { BodycamAPI } from '../registry.ts'
import { lying } from '../stumbleRig.ts'

/** Zombies already trip over the dead. This gives the wearer the same floor:
 * the chest camera climbs a body, slows, and lurches if a boot catches on it. */
export function registerBodycamModule({ camera, reducedMotion, state, register }: BodycamAPI): void {
  const { player } = state
  const footing = startFooting(player.position.x, player.position.z)

  register({
    // After the chest camera, which sets the pose afresh each frame, and
    // before the pistol, light and tracker, which all follow it.
    order: -90,
    onUpdate(dt) {
      // On the floor themselves. Let what is left of the height settle.
      const bodies = player.down ? [] : lying(state.zombies, player.position.y)
      if (tread(footing, player, bodies, dt)) {
        window.dispatchEvent(new CustomEvent('bodycam:tripped', { detail: { force: footing.force } }))
      }
      const { up, pitch, roll } = footingPose(footing, player.stride, player.speed, reducedMotion)
      if (!up && !pitch && !roll) return
      camera.position.y += up
      camera.rotation.x = MathUtils.clamp(camera.rotation.x + pitch, -1.54, 1.54)
      camera.rotation.z += roll
      camera.updateMatrixWorld()
    },
  })
}
