import { FOOTPRINT } from './asylum.ts'

// Metres, radians, candela and seconds. Keep the useful throw longer than the
// scattering volume so distant bars still catch the hot centre of the beam.
export const FLASHLIGHT = {
  angle: 0.41,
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

interface Direction { x: number; y: number; z: number }

/** Follow a unit world direction. Keep the filter independent of the
 * near-wall correction applied later to the light and its haze. */
export class BeamAim {
  private last = { x: 0, y: 0, z: 0 }
  private lag = { x: 0, y: 0, z: 0 }
  private aim = { x: 0, y: 0, z: 0 }

  update(dt: number, target: Direction) {
    const { last, lag, aim } = this
    // Forget old motion on a cut or a near reversal in a single frame.
    // The zero initial direction also starts the beam exactly on target.
    const dot = last.x * target.x + last.y * target.y + last.z * target.z
    const keep = Math.min(1, Math.max(0, 2 * dot))
    // Exact exponential following a target moving linearly over this
    // frame. Using the end pose for the entire frame loses lag at low fps.
    const t = 24 * dt
    const decay = keep * Math.exp(-t)
    const travel = t > 0 ? keep * -Math.expm1(-t) / t : keep
    lag.x = decay * lag.x + travel * (last.x - target.x)
    lag.y = decay * lag.y + travel * (last.y - target.y)
    lag.z = decay * lag.z + travel * (last.z - target.z)
    last.x = target.x
    last.y = target.y
    last.z = target.z

    // Softly bound the offset to 0.18 on the unit sphere (under 11°).
    // Only limit the output, so a steady sweep never resets the filter.
    const scale = 0.18 / Math.hypot(0.18, lag.x, lag.y, lag.z)
    const x = target.x + scale * lag.x, y = target.y + scale * lag.y, z = target.z + scale * lag.z
    const length = Math.hypot(x, y, z)
    aim.x = x / length
    aim.y = y / length
    aim.z = z / length
    return aim
  }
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
