import * as THREE from 'three'
import type { BodycamAPI } from '../registry.ts'
import type { Gasp } from '../breath.ts'
import { advanceReels, makeTackleWatch, reelPose, type Reel, type Tackle } from '../tackle.ts'

/** A zombie that arrives at a run hits the wearer with its whole weight. */
export function registerBodycamModule({ camera, state, reducedMotion, register }: BodycamAPI): void {
  const { player } = state
  const watch = makeTackleWatch()
  let reels: Reel[] = []

  register({
    // Before the hall (-200) confines the wearer, so a wall at their back holds.
    order: -250,
    onUpdate(dt) {
      if (player.down) reels = [] // the fall has the camera now
      if (!reels.length || dt <= 0) return
      const moved = advanceReels(reels, dt)
      reels = moved.reels
      const amount = reducedMotion ? 0.16 : 1
      player.position.x += amount * moved.x
      player.position.z += amount * moved.z
    },
  })
  register({
    // On the chest camera's fresh pose (-100), ahead of all that follows the lens.
    order: -95,
    onUpdate() {
      if (!reels.length) return
      const pose = reelPose(reels, player.yaw, reducedMotion)
      camera.position.y += pose.up
      camera.rotation.set(THREE.MathUtils.clamp(camera.rotation.x + pose.pitch, -1.54, 1.54),
        camera.rotation.y + pose.yaw, camera.rotation.z + pose.roll, 'YXZ')
      camera.updateMatrixWorld()
    },
  })
  register({
    order: 11, // once the zombies have moved
    onUpdate(dt) {
      const hit = watch(dt, player.position, state.zombies, player.down)
      if (!hit) return
      reels = [...reels.slice(-1), { ...hit, age: 0 }]
      window.dispatchEvent(new CustomEvent<Tackle>('bodycam:tackled', { detail: hit }))
      // It drives the air out of them.
      window.dispatchEvent(new CustomEvent<Gasp>('bodycam:breath', {
        detail: { way: 'out', effort: 0.55 + 0.45 * hit.force, seconds: 0.5 },
      }))
    },
  })
}
