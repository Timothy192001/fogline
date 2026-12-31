import * as THREE from 'three'
import { aimedAt } from '../audioSynth.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'
import { gripPose, haul, letGo, makeVest, take } from '../vestGrip.ts'

/** A zombie that lands a swipe keeps hold of the vest, and the lens with it.
 * Shoot it off, or haul until the cloth gives. */
export function registerBodycamModule({ camera, state, reducedMotion, register }: BodycamAPI): void {
  const vest = makeVest<BodycamState['zombies'][number]>()
  const from = new THREE.Vector3(), way = new THREE.Vector3()
  const tilt = new THREE.Euler(0, 0, 0, 'YXZ'), extra = new THREE.Quaternion()

  function struck(event: Event) {
    if (state.player.down) return
    const { x, z } = (event as CustomEvent<{ x: number; z: number }>).detail
    take(vest, state.zombies, x, z)
  }

  register({
    order: -190, // once the walls have had their say, and before the chest camera follows the feet
    onInit() { window.addEventListener('bodycam:struck', struck) },
    onUpdate(dt, { player }) {
      if (player.down) return letGo(vest)
      if (!haul(vest, player.position, player.velocity, dt)) return
      const speed = Math.hypot(player.velocity.x, player.velocity.z)
      player.stride += (speed - player.speed) * dt
      player.speed = speed
      camera.position.x = player.position.x
      camera.position.z = player.position.z
    },
    onShot() {
      if (!vest.grips.size) return
      camera.getWorldPosition(from)
      camera.getWorldDirection(way)
      const near = state.zombies.filter(z => z.alive && z.root.visible)
      const hit = near[aimedAt(from.toArray(), way.toArray(), near.map(z => z.root.position.toArray()))]
      if (hit) vest.grips.delete(hit)
    },
    dispose() {
      window.removeEventListener('bodycam:struck', struck)
      letGo(vest)
    },
  })
  register({
    order: -89, // on top of the chest camera, breath and injury, before everything that follows the lens
    onUpdate(_dt, { player }) {
      if (player.down) return
      const pose = gripPose(vest, player.yaw, reducedMotion)
      camera.position.x += pose.x
      camera.position.z += pose.z
      camera.quaternion.multiply(extra.setFromEuler(tilt.set(pose.pitch, pose.yaw, pose.roll)))
      camera.updateMatrixWorld()
    },
  })
}
