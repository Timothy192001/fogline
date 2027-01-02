// How often the wearer's boots land. Metres and seconds. No three import, so
// node can test it.
import { CHEST_CAMERA } from './cameraMotion.ts'

/** Ground a left and a right step cover at this speed. Going faster comes half
 * from longer steps and half from quicker ones, so both follow the square root
 * of the speed. The walk keeps the stride everything was tuned to. */
export function strideAt(speed: number): number {
  const { strideLength, walkSpeed } = CHEST_CAMERA
  // Coming to rest, stop shortening the step. It would never cover the ground.
  return strideLength * Math.sqrt(Math.max(0.25, speed / walkSpeed))
}

/** The camera, the hands and the foley all call `CHEST_CAMERA.strideLength` one
 * full cycle. Scale the ground covered to suit, and they stay in step. */
export function strideAdvance(ground: number, speed: number): number {
  return ground * CHEST_CAMERA.strideLength / strideAt(speed)
}
