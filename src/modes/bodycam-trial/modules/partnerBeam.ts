import * as THREE from 'three'
import { PARTNER_BEAM, partnerPattern } from '../partnerBeam.ts'
import type { BodycamAPI } from '../registry.ts'

function patternTexture() {
  const { side } = PARTNER_BEAM
  // The hot spot passes 1, and eight bits would band the dim spill.
  const texels = new Uint16Array(side * side * 4)
  partnerPattern(side).forEach((level, i) => {
    texels.fill(THREE.DataUtils.toHalfFloat(level), i * 4, i * 4 + 3)
    texels[i * 4 + 3] = THREE.DataUtils.toHalfFloat(1)
  })
  const texture = new THREE.DataTexture(texels, side, side, THREE.RGBAFormat, THREE.HalfFloatType)
  texture.name = 'Partner flashlight pattern'
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

/** Gives the partner's torch a hot spot and a dim spill. Its cone, colour and
 * intensity stay as they are, so its haze and lens flare do too. */
export function registerBodycamModule({ register }: Pick<BodycamAPI, 'register'>): void {
  let lamp: { beam: THREE.SpotLight; map: THREE.Texture | null; penumbra: number } | undefined
  let pattern: THREE.Texture | undefined

  register({
    // Straight after the partner (15), who joins between frames once loaded.
    // The pattern must be on before the light is first drawn, or every lit
    // material compiles a second time.
    order: 16,
    onUpdate(_dt, { lights }) {
      if (lamp) return
      const beam = lights.find(light => light.name === 'Partner flashlight')
      if (!(beam instanceof THREE.SpotLight)) return
      lamp = { beam, map: beam.map, penumbra: beam.penumbra }
      beam.map = pattern = patternTexture()
      beam.penumbra = PARTNER_BEAM.penumbra
    },
    dispose() {
      if (lamp) Object.assign(lamp.beam, { map: lamp.map, penumbra: lamp.penumbra })
      pattern?.dispose()
      lamp = pattern = undefined
    },
  })
}
