import * as THREE from 'three'
import type { Gasp } from '../breath.ts'
import { FRIGHT, frightPose, makeNerves, type Jolt } from '../fright.ts'

// Structural subset of the trial registry, so this file builds without it.
interface FrightState {
  player: { down: boolean }
  zombies: { root: THREE.Object3D; alive: boolean }[]
}

interface FrightHost {
  camera: THREE.PerspectiveCamera
  reducedMotion: boolean
  register(hooks: {
    order: number
    onInit(): void
    onUpdate(dt: number, state: FrightState): void
    dispose(): void
  }): void
}

/** Turning round to find one at arm's length makes the wearer jump, and the
 * camera on their chest with them. */
export function registerBodycamModule({ camera, reducedMotion, register }: FrightHost): void {
  const nerves = makeNerves<THREE.Object3D>()
  const way = new THREE.Vector3()
  let jolt: Jolt | null = null
  let age = 0, struck = false, gasped = true
  const hit = () => { struck = true }

  register({
    order: -80, // on top of the chest camera and the breath, before everything that follows the lens
    onInit() { window.addEventListener('bodycam:struck', hit) },
    onUpdate(dt, { player, zombies }) {
      camera.getWorldDirection(way)
      const flat = Math.hypot(way.x, way.z) || 1
      const threats = zombies.filter(({ alive, root }) => alive && root.visible)
        .map(({ root }) => ({ id: root, x: root.position.x, z: root.position.z }))
      const found = nerves(dt, { x: camera.position.x, z: camera.position.z, fx: way.x / flat, fz: way.z / flat },
        threats, player.down || struck)
      struck = false
      if (found) {
        jolt = found
        age = 0
        gasped = false
      } else age += dt
      if (player.down || age > FRIGHT.delay + FRIGHT.length) jolt = null
      if (!jolt) return

      if (!gasped && age >= FRIGHT.delay) {
        gasped = true
        const detail: Gasp = { way: 'in', effort: 0.55 + 0.45 * jolt.strength, seconds: 0.3 }
        window.dispatchEvent(new CustomEvent('bodycam:breath', { detail }))
      }
      // The camera is posed afresh every frame, so none of this adds up.
      const pose = frightPose(jolt, age, reducedMotion)
      camera.position.x += pose.x
      camera.position.y += pose.y
      camera.position.z += pose.z
      camera.rotation.set(THREE.MathUtils.clamp(camera.rotation.x + pose.pitch, -1.55, 1.55),
        camera.rotation.y, camera.rotation.z + pose.roll, 'YXZ')
      camera.updateMatrixWorld()
    },
    dispose() {
      window.removeEventListener('bodycam:struck', hit)
      jolt = null
    },
  })
}
