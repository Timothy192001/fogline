import { registerBodycamModule as bodyLamp } from '../../bodycam-trial/modules/lighting.ts'
import type { TrenchAPI } from '../registry.ts'

// Keep the shared shadow projection and flash pulse. In daylight the chest
// lamp should pick out nearby detail without bleaching a wall at arm's reach.
export function registerTrenchModule(api: TrenchAPI) {
  bodyLamp({ register(lamp) {
    api.register({
      ...lamp,
      onInit(ctx) {
        lamp.onInit(ctx)
        const beam = ctx.state.lights.find(light => light.name === 'Body flashlight')
        if (beam) beam.intensity = 7
      },
    })
  } })
}
