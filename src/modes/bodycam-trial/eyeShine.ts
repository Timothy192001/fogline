import { reflector } from './lighting.ts'

// Eyes that throw the flashlight straight back at the camera beside it.
// Metres, radians and seconds. No three import, so node can test it.
export const EYE_SHINE = {
  /** Just off the front of each eye, in the bind pose these heads share:
   * feet at 0, facing +Z, and the same again at -x. */
  at: { x: 0.0324, y: 1.686, z: 0.118 },
  /** Linear scene value with everything in line. Bright enough to bloom. */
  peak: 8,
  /** Half the glow is lost by the time the lamp and lens are this far apart,
   * as seen from the eye. It returns light only close to the way it came. */
  spread: 0.1,
  /** Half the light is lost at this distance. */
  reach: 9,
  /** Nearer than this the painted eyes take over. */
  close: { gone: 0.8, full: 2 },
  /** How squarely the head must face the lens, as cosines. */
  facing: { gone: 0.2, full: 0.65 },
  /** Going out on death, and back in on a return. */
  fade: 0.16,
  /** Across the whole glow. All but a faint halo is in the middle quarter. */
  size: 0.072,
  /** Never drawn smaller than this fraction of the picture's height, or it
   * would crawl and blink with every step. */
  least: 0.011,
} as const

interface Vector { x: number; y: number; z: number }
export interface Lamp {
  position: Vector
  /** Unit vector down the middle of the beam. */
  direction: Vector
  angle: number
  /** 1 at the flashlight's usual output, 0 when it is off. */
  level: number
}

function smooth(v: number, a: number, b: number) {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** What one eye sends back to the lens, 0 to `peak`. `forward` is the unit way
 * the face points. Walls and bodies in between are the renderer's business. */
export function eyeShine(eye: Vector, forward: Vector, lens: Vector, lamp: Lamp): number {
  const lx = lens.x - eye.x, ly = lens.y - eye.y, lz = lens.z - eye.z
  const bx = lamp.position.x - eye.x, by = lamp.position.y - eye.y, bz = lamp.position.z - eye.z
  const away = Math.hypot(lx, ly, lz), thrown = Math.hypot(bx, by, bz)
  if (away < 1e-4 || thrown < 1e-4 || lamp.level <= 0) return 0

  const { direction: d } = lamp
  const along = -(bx * d.x + by * d.y + bz * d.z)
  if (along <= 0) return 0
  // Fraction of the projected cone, as the reflector's pattern measures it.
  const off = Math.sqrt(Math.max(0, thrown * thrown - along * along)) / (along * Math.tan(lamp.angle))
  // Even the dim spill lights up an eye, well before it shows the body.
  const lit = Math.sqrt(reflector(off, 0))

  const faced = (lx * forward.x + ly * forward.y + lz * forward.z) / away
  const apart = Math.acos(Math.min(1, Math.max(-1, (lx * bx + ly * by + lz * bz) / (away * thrown))))
  const { peak, spread, reach, close, facing } = EYE_SHINE
  return peak * Math.min(1, lamp.level) * lit * smooth(faced, facing.gone, facing.full)
    * smooth(away, close.gone, close.full) / ((1 + (apart / spread) ** 2) * (1 + (away / reach) ** 2))
}

/** Eases towards lit while the zombie is up, and out once it is dead. */
export function advanceLife(level: number, alive: boolean, dt: number): number {
  return level + ((alive ? 1 : 0) - level) * (1 - Math.exp(-Math.max(0, dt) / EYE_SHINE.fade))
}
