// The Bodycam Trial's body lamp, unchanged: a stark cool-white beam from low
// on the chest with dust and haze in its cone, shadows behind every post and
// sandbag, and the muzzle flash lighting the trench for a frame. Replaces the
// host's plain fallback lamp while it is healthy.
import { registerBodycamModule as bodyLamp } from '../../bodycam-trial/modules/lighting.ts'
import type { TrenchAPI } from '../registry.ts'

export function registerTrenchModule(api: TrenchAPI) {
  bodyLamp(api)
}
