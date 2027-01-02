import type * as THREE from 'three'
import { recolour } from '../coolBeam.ts'
import type { BodycamAPI } from '../registry.ts'

/** The flashlight's bounce takes its colour from the beam, so it follows. The
 * partner's torch and the lamps on the walls keep their own warmer light. */
export function registerBodycamModule({ register }: Pick<BodycamAPI, 'register'>): void {
  let beam: THREE.Light | undefined
  let original: THREE.Color | undefined
  let originalUp: THREE.Vector3 | undefined

  register({
    order: 42, // the lighting module adds the beam at 40
    onInit({ state }) {
      beam = state.lights.find(light => light.name === 'Body flashlight')
      if (!beam) return
      original = beam.color.clone()
      originalUp = beam.shadow?.camera.up.clone()
      const { r, g, b } = original
      beam.color.setRGB(...recolour([r, g, b]))
    },
    onBeforeRender({ camera }) {
      // Three projects the reflector and its shadows through the same camera.
      // World up makes that projection spin when the beam sweeps past vertical.
      // Use the vest's up axis, leaving the lamp's lag and convergence intact.
      beam?.shadow?.camera.up.setFromMatrixColumn(camera.matrixWorld, 1).normalize()
    },
    dispose() {
      if (beam && original) beam.color.copy(original)
      if (originalUp) beam?.shadow?.camera.up.copy(originalUp)
      beam = original = originalUp = undefined
    },
  })
}
