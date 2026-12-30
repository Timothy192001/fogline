// The Bodycam Trial's recording look, unchanged: shutter smear, bloom round
// the lamps, heavy vignette, red/blue fringes at the edges, the bleak grade and
// fine sensor grain. It takes over the frame's draw.
import { registerBodycamModule as bodycamGrade } from '../../bodycam-trial/modules/postfx.ts'
import type { TrenchAPI } from '../registry.ts'

export function registerTrenchModule(api: TrenchAPI) {
  bodycamGrade(api)
}
