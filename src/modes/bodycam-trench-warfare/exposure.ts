import { FLASHLIGHT } from '../bodycam-trial/lighting.ts'
import { TRENCH, WALLS } from './layout.ts'

export const DAYLIGHT_LAMP = 2.4

interface Vec { x: number; y: number; z: number }

// Meter the light reflected back along the body lamp's actual axis, including
// its lag during a pan. Intersect the trench planes instead of reading back
// pixels or casting into thousands of triangles. A ray over the lip escapes.
export function beamReturn(origin: Vec, ray: Vec, intensity: number, decay: number) {
  let range = ray.y < 0 ? (TRENCH.floor - origin.y) / ray.y : Infinity
  let incidence = Math.max(0, -ray.y)
  for (const w of WALLS) {
    const facing = -(ray.x * w.nx + ray.z * w.nz)
    if (facing <= 0) continue
    const depth = ((origin.x - w.x0) * w.nx + (origin.z - w.z0) * w.nz + TRENCH.batter * 0.5) / facing
    if (depth <= 0 || depth >= range) continue
    const h = origin.y + depth * ray.y
    if (h > (w.kind === 'rear' ? TRENCH.parados : TRENCH.parapet)) continue
    const x = origin.x + depth * ray.x, z = origin.z + depth * ray.z
    if (x < Math.min(w.x0, w.x1) - TRENCH.batter || x > Math.max(w.x0, w.x1) + TRENCH.batter ||
        z < Math.min(w.z0, w.z1) - TRENCH.batter || z > Math.max(w.z0, w.z1) + TRENCH.batter) continue
    range = depth
    incidence = facing
  }
  // The hotspot covers less of the picture as the offset lamp gets right
  // up against a wall. Cap the reading to keep the rifle legible.
  return intensity / FLASHLIGHT.intensity * incidence / Math.max(0.55, range) ** decay
}

export class Exposure {
  private gain = 1.75
  private sinceShot = Infinity
  private pending = false

  fire() { this.pending = true }

  step(dt: number, reflected: number, lamps: number, reduced: boolean, elevation: number) {
    // Meter the changing fraction of sky and nearby highlights in stops.
    // A close wall or the first frame after a flash must retain shadow detail.
    this.sinceShot = this.pending ? 0 : this.sinceShot + dt
    this.pending = false
    const sky = Math.max(0, Math.min(1, elevation * 1.5 + 0.15))
    const overload = Math.exp(-this.sinceShot / 0.11)
    const stops = 0.32 * sky + Math.min(0.18, 3 * reflected + 0.04 * lamps) + 0.4 * overload
    const target = 1.8 * 2 ** -stops
    const rate = target < this.gain ? 6 : 3
    const react = reduced ? 0.32 : 1
    const k = this.sinceShot === 0 ? 0 : -Math.expm1(-dt * rate * react)
    this.gain *= (target / this.gain) ** k
    const flash = reduced ? 0 : Math.exp(-this.sinceShot / 0.031)
    const shutter = (1 + 0.25 * this.gain) / 640
    return { gain: this.gain * (1 + 0.38 * flash), flash, shutter }
  }
}
