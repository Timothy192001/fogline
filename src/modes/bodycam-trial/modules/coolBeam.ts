import type * as THREE from 'three'
import { recolour } from '../coolBeam.ts'
import type { BodycamAPI } from '../registry.ts'

/** The flashlight's bounce takes its colour from the beam, so it follows. The
 * partner's torch and the lamps on the walls keep their own warmer light. */
export function registerBodycamModule({ register }: Pick<BodycamAPI, 'register'>): void {
  let beam: THREE.Light | undefined
  let original: THREE.Color | undefined

  register({
    order: 42, // the lighting module adds the beam at 40
    onInit({ state }) {
      beam = state.lights.find(light => light.name === 'Body flashlight')
      if (!beam) return
      original = beam.color.clone()
      const { r, g, b } = original
      beam.color.setRGB(...recolour([r, g, b]))
    },
    dispose() {
      if (beam && original) beam.color.copy(original)
      beam = original = undefined
    },
  })
}
