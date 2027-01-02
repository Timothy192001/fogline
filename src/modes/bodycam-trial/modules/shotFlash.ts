import type * as THREE from 'three'
import type { BodycamAPI } from '../registry.ts'
import { shotFlash } from '../shotFlash.ts'

/** Gives each shot its own flash down the hall. The lighting module still
 * times, places and shadows it. The viewmodel sizes its flame to match. */
export function registerBodycamModule({ register, reducedMotion }: Pick<BodycamAPI, 'register' | 'reducedMotion'>): void {
  if (reducedMotion) return // the same steady flash every time
  let light: THREE.Light | undefined
  let original: THREE.Color | undefined
  let strength = 1

  register({
    order: 41, // the lighting module sets the flash afresh each frame at 40
    onInit({ state }) {
      light = state.lights.find(l => l.name === 'Muzzle flash')
      original = light?.color.clone()
    },
    onShot({ weapon }) {
      const shot = shotFlash(weapon.shots)
      strength = shot.strength
      light?.color.setRGB(...shot.color)
    },
    onBeforeRender() {
      if (light) light.intensity *= strength
    },
    dispose() {
      if (light && original) light.color.copy(original)
      light = original = undefined
    },
  })
}
