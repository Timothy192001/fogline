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
  /** Wet hands (Step 33): rain, water or blood on the hands make skin and nails shiny for `handSeconds`, then they
   *  dry over `handDry`. Level per source (0..1); nails' roughness when fully wet. */
  handSeconds: 30,
  handDry: 8,
  handSources: { rain: 0.7, water: 1, blood: 0.85 } as Record<'rain' | 'water' | 'blood', number>,
  nailWetRoughness: 0.1,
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


/** How wet the hands are (0..1): set by a source, held for WET.handSeconds, then drying over WET.handDry. */
export class WetHands {
  value = 0
  private peak = 0
  private age = 1e9
  wet(source: keyof typeof WET.handSources): void {
    const v = WET.handSources[source]
    this.peak = Math.max(v, this.age < WET.handSeconds + WET.handDry ? this.value : 0)
    this.age = 0
  }
  update(dt: number): number {
    this.age += dt
    const t = this.age - WET.handSeconds
    this.value = t <= 0 ? this.peak : Math.max(0, this.peak * (1 - t / WET.handDry))
    return this.value
  }
}

/** Put a hand wetness on a character: skin shaders (bfSkin.w, read on the hands) and the nail material's roughness. */
export function applyWetHands(root: THREE.Object3D, w: number): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const u = m.userData.bfSkinUniforms as { bfSkin: { value: THREE.Vector4 } } | undefined
      if (u) u.bfSkin.value.w = w
      if (m.name === 'mh_nails') {
        const sm = m as THREE.MeshStandardMaterial
        const dry = (sm.userData.dryRoughness ??= sm.roughness) as number
        sm.roughness = dry + (WET.nailWetRoughness - dry) * w
      }
    }
  })
}
