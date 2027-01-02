import type * as THREE from 'three'
import { recolour, tintReflector } from '../coolBeam.ts'
import type { BodycamAPI } from '../registry.ts'

/** The flashlight's bounce takes its colour from the beam, so it follows. The
 * partner's torch and the lamps on the walls keep their own warmer light. */
export function registerBodycamModule({ register }: Pick<BodycamAPI, 'register'>): void {
  let beam: THREE.Light | undefined
  let original: THREE.Color | undefined
  let restoreMap: (() => void) | undefined

  register({
    order: 42, // the lighting module adds the beam at 40
    onInit({ state }) {
      beam = state.lights.find(light => light.name === 'Body flashlight')
      if (!beam) return
      original = beam.color.clone()
      const { r, g, b } = original
      beam.color.setRGB(...recolour([r, g, b]))

      // Lighting builds the mask before the first draw. Leave other maps alone.
      const map = (beam as THREE.Light & { map?: THREE.DataTexture }).map
      if (!map?.isDataTexture) return
      const { data, width, height } = map.image
      if (!(data instanceof Uint8Array) || data.length !== width * height * 4) return
      const tinted = tintReflector(data)
      if (!tinted) return
      map.image.data = tinted
      map.needsUpdate = true
      restoreMap = () => {
        if (map.image.data !== tinted) return
        map.image.data = data
        map.needsUpdate = true
      }
    },
    dispose() {
      restoreMap?.()
      restoreMap = undefined
      if (beam && original) beam.color.copy(original)
      beam = original = undefined
    },
  })
}
