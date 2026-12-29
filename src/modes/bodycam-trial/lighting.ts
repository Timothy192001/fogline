import { FOOTPRINT } from './asylum.ts'

// Metres, radians, candela and seconds. Keep the useful throw longer than the
// scattering volume so distant bars still catch the hot centre of the beam.
export const FLASHLIGHT = {
  angle: 0.41,
  // Light that misses the reflector leaves the bezel as a wide, dim skirt.
  spillAngle: 0.7,
  spill: 0.055,
  range: 19,
  intensity: 148,
  muzzleIntensity: 70,
  // Plaster on every side hands the light on down the hall, so it falls off
  // more slowly than in the open. It also spares whoever is beside the muzzle.
  muzzleDecay: 1.5,
  muzzleRange: 16,
  flashDuration: 0.065,
  dustWidth: 10,
} as const

export function lightingBudget(quality: string) {
  // Auto includes phones. Hold the shadow map at half the usual world size
  // even on high: all its texels are concentrated inside one narrow spot.
  return quality === 'low'
    ? { shadow: 256, flash: 0, layers: 8, motes: 768 }
    // The muzzle flash looks six ways, but only on the frame a shot is fired.
    : { shadow: 512, flash: quality === 'auto' ? 256 : 512, layers: 12, motes: 1536 }
}

interface Spot { x: number; z: number }

/** How much of the way from the camera out to the muzzle is clear of the walls
 * and their joinery, 0 to 1. A flash inside a wall would light nothing. */
export function muzzleReach(from: Spot, to: Spot): number {
  let reach = 1
  const limit = (a: number, b: number, low: number, high: number) => {
    const edge = b > high ? high : b < low ? low : b
    if (edge !== b) reach = Math.min(reach, Math.max(0, (edge - a) / (b - a)))
  }
  limit(from.x, to.x, -FOOTPRINT.x - 0.22, FOOTPRINT.x + 0.22)
  limit(from.z, to.z, FOOTPRINT.far - 0.5, FOOTPRINT.near + 0.5)
  return reach
}

/** Bright core, soft reflector shoulder and a faint scallop in the spill.
 * Coordinates are fractions of the projected cone radius. The spotlight's
 * own penumbra further feathers the outer edge. */
export function reflector(x: number, y: number): number {
  const r = Math.hypot(x, y)
  if (r >= 1) return 0
  const a = Math.atan2(y, x)
  const edge = r * (1 + 0.018 * Math.sin(7 * a) + 0.012 * Math.cos(13 * a))
  const core = Math.exp(-5.6 * edge * edge)
  const shoulder = 0.21 * Math.exp(-((edge - 0.54) ** 2) * 22)
  return Math.min(1, (core + shoulder) * (1 - r ** 4))
}

/** The hot cone's radius as a fraction of the whole lamp's. */
export const THROW = Math.tan(FLASHLIGHT.angle) / Math.tan(FLASHLIGHT.spillAngle)

function smooth(t: number, a: number, b: number) {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return x * x * (3 - 2 * x)
}

/** Everything the lamp throws, over the spill cone. The hot cone feathers out
 * into the skirt here, so the spotlight's own penumbra only closes the skirt. */
export function beamProfile(x: number, y: number): number {
  const r = Math.hypot(x, y) / THROW
  const angle = Math.atan(r * Math.tan(FLASHLIGHT.angle))
  const feather = smooth(Math.cos(angle), Math.cos(FLASHLIGHT.angle), Math.cos(0.22 * FLASHLIGHT.angle))
  const skirt = FLASHLIGHT.spill * Math.max(0, 1 - x * x - y * y) ** 2
  return skirt + (1 - skirt) * feather * reflector(x / THROW, y / THROW)
}

/** Pin the peak to the first draw after a shot, including on a slow frame.
 * The tail then follows simulation time and cannot accumulate across shots. */
export class MuzzlePulse {
  private age = Infinity
  private pending = false

  fire() {
    this.pending = true
    this.age = 0
  }

  advance(dt: number): number {
    if (!this.pending) this.age += dt
    this.pending = false
    const remaining = Math.max(0, 1 - this.age / FLASHLIGHT.flashDuration)
    return FLASHLIGHT.muzzleIntensity * remaining ** 3
  }
}

/** A short wrist lag on pans. Never let a snap turn leave the beam behind. */
export function aimBlend(dt: number, alignment: number): number {
  if (alignment < 0.95) return 1
  return 1 - Math.exp(-24 * dt)
}

/** Geometric sampling puts most slices in the first few metres where
 * parallax, light density and the chance of a nearby occluder are greatest. */
export function layerDepth(index: number, count: number): number {
  return 0.48 * 22 ** ((index + 0.5) / count)
}

/** One immutable pool, xyz in a world-aligned tile plus an independent
 * random phase per point. The vertex shader advects and wraps it. */
export function dustPool(count: number): Float32Array {
  let seed = 0x71fe23
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const data = new Float32Array(count * 4)
  for (let i = 0; i < data.length; i += 4) {
    data[i] = random() * FLASHLIGHT.dustWidth
    data[i + 1] = random() * FLASHLIGHT.dustWidth
    data[i + 2] = random() * FLASHLIGHT.dustWidth
    data[i + 3] = random()
  }
  return data
}
