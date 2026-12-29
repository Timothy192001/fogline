import * as THREE from 'three'
import type { BodycamAPI } from '../registry.ts'
import { advanceJolts, joltPose, makeWallWatch, type Bump, type Jolt } from '../wallBump.ts'

/** The wearer's body meets the walls, not just a limit on where they can go. */
export function registerBodycamModule({ camera, state, reducedMotion, register }: BodycamAPI): void {
  const watch = makeWallWatch()
  let jolts: Jolt[] = []

  register({
    // After the hall has confined the wearer (-200) and the chest camera has
    // been posed afresh (-100), before anything that follows the lens.
    order: -90,
    onUpdate(dt, { player }) {
      const bump = watch(dt, player.velocity, player.down)
      if (bump) {
        jolts = [...jolts.slice(-1), { ...bump, age: 0 }]
        window.dispatchEvent(new CustomEvent<Bump>('bodycam:wall', { detail: bump }))
      }
      if (player.down) jolts = [] // the fall has the camera now
      if (!jolts.length) return
      jolts = advanceJolts(jolts, dt)
      const pose = joltPose(jolts, state.player.yaw, reducedMotion)
      camera.position.x += pose.x
      camera.position.z += pose.z
      camera.rotation.set(THREE.MathUtils.clamp(camera.rotation.x + pose.pitch, -1.54, 1.54),
        camera.rotation.y + pose.yaw, camera.rotation.z + pose.roll, 'YXZ')
      camera.updateMatrixWorld()
    },
  })
}
