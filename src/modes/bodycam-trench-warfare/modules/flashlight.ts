import { registerBodycamModule as bodyLamp } from '../../bodycam-trial/modules/lighting.ts'
import type { TrenchAPI } from '../registry.ts'

// Keep the shared shadow projection and flash pulse. The fight is in overcast
// daylight, so the chest lamp stays off: even a weak beam threw a bright white
// disc onto the fire step and the ladder post an arm's length ahead.
export function registerTrenchModule(api: TrenchAPI) {
  bodyLamp({ register(lamp) {
    api.register({
      ...lamp,
      onInit(ctx) {
        lamp.onInit(ctx)
        const beam = ctx.state.lights.find(light => light.name === 'Body flashlight')
        if (beam) beam.intensity = 0
      },
    })
  } })
}
