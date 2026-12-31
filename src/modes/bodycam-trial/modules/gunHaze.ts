import type * as THREE from 'three'
import { GUN_HAZE, addShot, cleanAir, drift, makeScaler, thickness } from '../gunHaze.ts'
import type { BodycamAPI } from '../registry.ts'

/** The two flashlights' hazes, the uniform each sets its strength with, and the
 * most to add to it. */
const HAZES = [
  ['Flashlight haze', 'sliceWeight', GUN_HAZE.own],
  ['Partner flashlight haze', 'weight', GUN_HAZE.partner],
] as const

function inScene(node: THREE.Object3D, scene: THREE.Scene) {
  for (let at: THREE.Object3D | null = node; at; at = at.parent) if (at === scene) return true
  return false
}

/** Finds a haze when it is needed. The partner's arrives late, and either can
 * leave. The number is looked up each time, as phoneHaze swaps the table. */
function follow(scene: THREE.Scene, name: string, uniform: string, gain: number) {
  const scaler = makeScaler()
  let mesh: THREE.Object3D | undefined
  const slot = () => {
    const { uniforms } = ((mesh as THREE.Mesh | undefined)?.material ?? {}) as Partial<THREE.ShaderMaterial>
    const found = uniforms?.[uniform]
    return typeof found?.value === 'number' ? found as { value: number } : undefined
  }
  function restore() {
    const strength = slot()
    if (strength) scaler.restore(strength)
    mesh = undefined
  }
  return {
    restore,
    thicken(smoke: number) {
      if (mesh && !inScene(mesh, scene)) restore()
      mesh ??= scene.getObjectByName(name)
      const strength = slot()
      if (strength) scaler.apply(strength, 1 + gain * smoke)
    },
  }
}

/** Smoke from the pistol builds up in the hall and thickens both beams. */
export function registerBodycamModule({ scene, register }: Pick<BodycamAPI, 'scene' | 'register'>): void {
  const beams = HAZES.map(([name, uniform, gain]) => follow(scene, name, uniform, gain))
  let air = cleanAir()
  let clean = true
  register({
    order: 45, // after the lighting (40) and the phone's lighter haze (41)
    onShot() { air = addShot(air) },
    onUpdate(dt) { air = drift(air, dt) },
    onBeforeRender() {
      const smoke = thickness(air)
      if (smoke > 0) beams.forEach(beam => beam.thicken(smoke))
      else if (!clean) beams.forEach(beam => beam.restore())
      clean = smoke === 0
    },
    dispose() { beams.forEach(beam => beam.restore()) },
  })
}
