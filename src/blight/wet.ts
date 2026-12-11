// Wet surfaces (Step 20): rain soaks the village over about 30 s and it dries over a few minutes. Wet stone, timber
// and mud get darker and shinier; puddles stay glassy all the time and reflect the torches.
import * as THREE from 'three'

export const WET = {
  /** Seconds to soak through in rain, and to dry out after. */
  wetSeconds: 30,
  drySeconds: 180,
  /** At full wetness: how much darker (0..1) and how much smoother (roughness multiplier). */
  darken: 0.35,
  smooth: 0.4,
  /** Puddles: colour, roughness and soft edge. */
  puddle: { color: 0x15120f, roughness: 0.05, opacity: 0.92 },
}

/** How wet the ground is (0..1), rising in rain and drying slowly after. */
export class Wetness {
  value = 0
  rain = false
  update(dt: number): number {
    const rate = this.rain ? 1 / WET.wetSeconds : -1 / WET.drySeconds
    this.value = Math.min(1, Math.max(0, this.value + rate * dt))
    return this.value
  }
}

/** Darken and smooth materials by wetness `w` (keeps each one's dry values in userData). */
export function applyWet(mats: THREE.MeshStandardMaterial[], w: number): void {
  for (const m of mats) {
    const d = (m.userData.dry ??= { color: m.color.clone(), roughness: m.roughness }) as { color: THREE.Color; roughness: number }
    m.color.copy(d.color).multiplyScalar(1 - WET.darken * w)
    m.roughness = d.roughness * (1 - (1 - WET.smooth) * w)
  }
}
