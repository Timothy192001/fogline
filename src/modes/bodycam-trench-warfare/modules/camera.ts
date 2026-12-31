import { registerBodycamModule as chestCamera } from '../../bodycam-trial/modules/camera.ts'
import { CHEST_CAMERA } from '../../bodycam-trial/cameraMotion.ts'
import { fitFov } from '../../../engine/orient.ts'
import { floorAt, TRENCH } from '../layout.ts'
import { KitMotion } from '../kitMotion.ts'
import type { TrenchAPI } from '../registry.ts'

export function registerTrenchModule(api: TrenchAPI) {
  const { camera, reducedMotion } = api
  const kit = new KitMotion()
  chestCamera(api)
  api.register({
    // After the Trial's absolute pose, before the rifle and lamp. The Trial
    // owns the warp and restores the original projection when unloaded.
    order: -90,
    onResize() {
      camera.fov = fitFov(CHEST_CAMERA.fov, camera.aspect) + 5
      camera.updateProjectionMatrix()
    },
    onShot() { kit.fire(Math.random()) },
    onUpdate(dt, { player }) {
      const { x, z } = player.position
      const height = player.position.y + player.height
      const pose = kit.step(dt, player, floorAt(x, z) === TRENCH.mud, reducedMotion, {
        x: camera.position.x - x,
        y: camera.position.y - height,
        z: camera.position.z - z,
        yaw: camera.rotation.y - player.yaw,
        pitch: camera.rotation.x - player.pitch,
        roll: camera.rotation.z,
      })
      camera.position.set(x + pose.x, height + pose.y, z + pose.z)
      const pitch = Math.max(-1.54, Math.min(1.54, player.pitch + pose.pitch))
      camera.rotation.set(pitch, player.yaw + pose.yaw, pose.roll, 'YXZ')
      camera.updateMatrixWorld()
      if (pose.gasp) window.dispatchEvent(new CustomEvent('bodycam:breath', { detail: pose.gasp }))
    },
  })
}
