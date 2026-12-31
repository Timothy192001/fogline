import * as THREE from 'three'
import { FALLEN } from '../contacts.ts'
import { BOUNCE, bounceFrom, follow, type Figure, type Vec } from '../bounce.ts'

// Structural subset of the trial registry, so this file builds without it.
interface BounceState {
  zombies: { root: THREE.Object3D; alive?: boolean }[]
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

// Reuse the floor contact rig through the whole fall. The actor root stays
// at the kill site even as the ragdoll moves out of the beam.
function bind(root: THREE.Object3D) {
  const parts = []
  for (const [from, to, radius] of [...FALLEN, ['upperarm_l', 'upperarm_r', 0.09] as const]) {
    const start = root.getObjectByName(from), end = root.getObjectByName(to)
    if (!start || !end) continue
    parts.push({ start, end, radius, a: new THREE.Vector3(), b: new THREE.Vector3() })
  }
  return parts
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
  const rigs = new WeakMap<THREE.Object3D, ReturnType<typeof bind>>()
  const figures: Figure[] = []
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
      figures.length = 0
      for (const { root, alive } of zombies) {
        if (!root.visible || root.parent !== scene) continue
        let parts = rigs.get(root)
        if (!parts) {
          parts = bind(root)
          rigs.set(root, parts)
        }
        if (!parts.length) {
          if (alive) figures.push(root.position)
          continue
        }
        root.updateWorldMatrix(true, true)
        for (const part of parts) {
          part.a.setFromMatrixPosition(part.start.matrixWorld)
          part.b.setFromMatrixPosition(part.end.matrixWorld)
          if (part.end.name === 'Head') part.b.lerp(part.a, -1)
          figures.push(part)
        }
      }
      const partner = scene.getObjectByName('Flashlight partner')
      if (partner) figures.push(partner.position)

      way.subVectors(beam.target.position, beam.position).normalize()
      const glow = bounceFrom(beam.position.toArray() as Vec, way.toArray() as Vec, figures)
      const k = lit ? follow(elapsed) : 1
      elapsed = 0
      lit = true
      place.set(...glow.position)
      lamp.position.lerp(place, k)
      normal.lerp(place.set(...glow.normal), k)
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
