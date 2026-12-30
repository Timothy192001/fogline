// The Bodycam Trial's chest camera, unchanged: wide lens with barrel
// distortion, the figure-eight walk bob, lean and lag into turns, the harness
// trailing the wearer's acceleration, and the snap of each shot. The trench
// state carries everything it reads (player, weapon.shots, height = chest).
import { registerBodycamModule as chestCamera } from '../../bodycam-trial/modules/camera.ts'
import type { TrenchAPI } from '../registry.ts'

export function registerTrenchModule(api: TrenchAPI) {
  chestCamera(api)
}
