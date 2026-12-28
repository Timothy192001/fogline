// Metres, radians, candela and seconds. Keep the useful throw longer than the
// scattering volume so distant bars still catch the hot centre of the beam.
export const FLASHLIGHT = {
  angle: 0.53,
  hazeAngle: 0.41,
  range: 19,
  intensity: 148,
  muzzleIntensity: 115,
  flashDuration: 0.065,
  dustWidth: 10,
} as const

export function lightingBudget(quality: string) {
  // Auto includes phones. Hold the shadow map at half the usual world size
  // even on high: all its texels are concentrated inside one narrow spot.
  return quality === 'low'
    ? { shadow: 256, layers: 8, motes: 768 }
    : { shadow: 512, layers: 12, motes: 1536 }
}

/** Two overlapping lobes: a focused hotspot and the reflector's broad
 * spill. Only the spill picks up the scalloped edge of the reflector.
 * Coordinates are fractions of the projected cone radius. */
export function reflector(x: number, y: number): number {
  const r = Math.hypot(x, y)
  if (r >= 1) return 0
  const a = Math.atan2(y, x)
  const edge = r * (1 + 0.018 * Math.sin(7 * a) + 0.012 * Math.cos(13 * a))
  const core = 0.75 * Math.exp(-14 * r * r)
  const spill = 0.25 * Math.exp(-2.6 * edge * edge)
  // Ease to black before the projected texture wraps at the cone boundary.
  return (core + spill) * (1 - r ** 6) ** 2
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
