// Keep the Trial's moving shadow, dust and full muzzle pulse. In daylight
// the lamp is only a small local fill, even with a wall at arm's length.
import * as THREE from 'three'
import { registerBodycamModule as bodyLamp } from '../../bodycam-trial/modules/lighting.ts'
import { DAYLIGHT_LAMP } from '../exposure.ts'
import type { TrenchAPI } from '../registry.ts'

export function registerTrenchModule(api: TrenchAPI) {
  bodyLamp(api)
  api.register({
    order: 41,
    onInit({ scene }) {
      const lamp = scene.getObjectByName('Body flashlight')
      if (lamp instanceof THREE.SpotLight) lamp.intensity = DAYLIGHT_LAMP
    },
  })
}
