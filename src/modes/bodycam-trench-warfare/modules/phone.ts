import { registerBodycamModule as phoneHaze } from '../../bodycam-trial/modules/phoneHaze.ts'
import { registerBodycamModule as phoneResolution } from '../../bodycam-trial/modules/phoneResolution.ts'
import type { TrenchAPI } from '../registry.ts'

// Auto and Low on touch screens. Reduce the beam's overdraw first, then
// let sustained frame times drive the buffer size and dust pixel scale.
export function registerTrenchModule(api: TrenchAPI) {
  phoneHaze(api)
  phoneResolution(api)
}
