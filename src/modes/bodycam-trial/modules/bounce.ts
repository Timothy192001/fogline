import * as THREE from 'three'
import { BOUNCE, bounceFrom, follow, type Figure, type Vec } from '../bounce.ts'

// Structural subset of the trial registry, so this file builds without it.
interface BounceState {
  zombies: { root: THREE.Object3D }[]
  lights: THREE.Light[]
}

interface BounceHost {
  scene: THREE.Scene
  state: BounceState
  register(hooks: {
    order: number
    onInit(): void
    onUpdate(dt: number): void
    onBeforeRender(state: BounceState): void
    dispose(): void
  }): void
}

export function registerBodycamModule(api: BounceHost): void {
  const { scene, state } = api
  // A half sphere facing off the surface: nothing leaks behind the wall, and
  // the lit patch does not light itself a second time. In the scene from the
  // start, because a new light would recompile every material.
  const lamp = new THREE.SpotLight(0xffffff, 0, BOUNCE.range, Math.PI / 2, 1, 2)
  lamp.name = 'Flashlight bounce'
  const place = new THREE.Vector3(), normal = new THREE.Vector3(), way = new THREE.Vector3()
  const tint = new THREE.Color()
  let elapsed = 0, lit = false

  api.register({
    order: 60, // after the flashlight, and anything that corrects its aim
    onInit() {
      scene.add(lamp, lamp.target)
      state.lights.push(lamp)
    },
    onUpdate(dt) { elapsed += dt },
    onBeforeRender({ zombies }) {
      const beam = scene.getObjectByName('Body flashlight') as THREE.SpotLight | undefined
      if (!beam) {
        lamp.intensity = 0
        lit = false
        return
      }
      const figures: Figure[] = []
      // Bodies on the floor are left out: the beam passes over them.
      for (const entry of zombies as { root: THREE.Object3D; alive?: boolean }[]) {
        if (entry.alive) figures.push(entry.root.position)
      }
      const partner = scene.getObjectByName('Flashlight partner')
      if (partner) figures.push(partner.position)

      way.subVectors(beam.target.position, beam.position).normalize()
      const glow = bounceFrom(beam.position.toArray() as Vec, way.toArray() as Vec, figures)
      place.set(...glow.position)
      way.set(...glow.normal)
      // Move the tint and energy with the patch, especially on a fast
      // turn from the bright far end of the hall onto nearby dark wood.
      const k = lit ? follow(elapsed, lamp.position.distanceTo(place), normal.dot(way)) : 1
      elapsed = 0
      lit = true
      lamp.position.lerp(place, k)
      normal.lerp(way, k).normalize()
      lamp.target.position.copy(lamp.position).add(normal)
      lamp.color.lerp(tint.setRGB(...glow.color).multiply(beam.color), k)
      lamp.intensity += (glow.intensity - lamp.intensity) * k
    },
    dispose() {
      lamp.removeFromParent()
      lamp.target.removeFromParent()
      const at = state.lights.indexOf(lamp)
      if (at >= 0) state.lights.splice(at, 1)
      lamp.dispose()
    },
  })
}
