// Blighthold light in real-world-like units. three.js r170 always uses physical units: point/spot lights in
// candela (lm / 4π for a bare flame), directional lights in lux. Real night values are tiny (moonlight ~0.25 lux),
// so everything is multiplied by one NIGHT gain and the tone mapper's exposure does the rest, the way a camera
// would. Change the look here, not in the systems that make lights.
import * as THREE from 'three'

export const LIGHTS = {
  /** One gain for every light (a camera's exposure for a night scene). */
  nightGain: 1.8,
  /** Moon: illuminance on the ground (lux, before the gain on moonGain), colour temperature, blue tint. */
  moon: { lux: 0.25, moonGain: 5.3, kelvin: 4100, blue: 0.18 },
  /** Sky fill (hemisphere), as a share of the moon, and the ground bounce colour. */
  skyFill: { share: 0.55, sky: 0x33415c, ground: 0x17130f },
  /** Fire sources: luminous flux (lm), colour temperature (K), useful range (m). */
  torch: { lm: 150, kelvin: 1900, range: 16 },
  brazier: { lm: 600, kelvin: 1850, range: 24 },
  beacon: { lm: 3000, kelvin: 1800, range: 70 },
  candle: { lm: 12, kelvin: 1850, range: 4 },
  forge: { lm: 900, kelvin: 1700, range: 14 },
  /** Tone mapping exposure (Step 14 picks the tone mapper). */
  exposure: 1.2,
}

/**
 * Realism Stage 1: readable night on phones. Low and Medium have no ambient occlusion, eye adaptation or
 * cascaded shadows, so the gaps between torch pools went near-black on a phone screen. These lift the sky fill
 * (walls, ground), the probe light (people), the exposure a little, and the cool rim on the dead. The fires keep
 * their warmth because the fill is cool and the tone mapper rolls the flames off.
 */
export const READABLE: Record<'low' | 'medium' | 'high' | 'ultra', { fill: number; moon: number; exposure: number; rim: number }> = {
  low: { fill: 3.4, moon: 1.6, exposure: 1.1, rim: 0.16 },
  medium: { fill: 2.8, moon: 1.45, exposure: 1.06, rim: 0.13 },
  high: { fill: 1.4, moon: 1.15, exposure: 1, rim: 0.09 },
  ultra: { fill: 1.3, moon: 1.1, exposure: 1, rim: 0.08 },
}

/** The tier's moon boost (set once on entering Thornwick; the sky resets the moon from moonLux() every frame). */
let moonBoost = 1
export function setMoonBoost(k: number): void { moonBoost = k }

/** Candela for a bare flame of `lm` lumens, with the night gain. */
export function candela(lm: number): number {
  return (lm / (4 * Math.PI)) * LIGHTS.nightGain
}

/** Moon illuminance as used by the directional light. */
export function moonLux(): number {
  return LIGHTS.moon.lux * LIGHTS.moon.moonGain * LIGHTS.nightGain * moonBoost
}

/**
 * Colour of a black body at `k` kelvin (Tanner Helland's fit, good from 1000 K to 40000 K), as linear-ish
 * 0..1 RGB in sRGB primaries. Fire is ~1800-1900 K (deep orange), moonlight ~4100 K seen as cool.
 */
export function kelvinRgb(k: number): [number, number, number] {
  const t = k / 100
  let r: number, g: number, b: number
  if (t <= 66) { r = 255; g = 99.4708025861 * Math.log(t) - 161.1195681661 } else { r = 329.698727446 * Math.pow(t - 60, -0.1332047592); g = 288.1221695283 * Math.pow(t - 60, -0.0755148492) }
  if (t >= 66) b = 255
  else if (t <= 19) b = 0
  else b = 138.5177312231 * Math.log(t - 10) - 305.0447927307
  const c = (v: number) => Math.min(255, Math.max(0, v)) / 255
  return [c(r), c(g), c(b)]
}

/** A three.js colour for a colour temperature, optionally pushed toward blue (moonlight reads cool). */
export function kelvinColor(k: number, blue = 0): THREE.Color {
  const [r, g, b] = kelvinRgb(k)
  return new THREE.Color().setRGB(r * (1 - blue * 0.5), g * (1 - blue * 0.15), Math.min(1, b + blue), THREE.SRGBColorSpace)
}

export type FireKind = 'torch' | 'brazier' | 'beacon' | 'candle' | 'forge'

/** A point light for a fire source in the right units. */
export function fireLight(kind: FireKind): THREE.PointLight {
  const d = LIGHTS[kind]
  const l = new THREE.PointLight(kelvinColor(d.kelvin), candela(d.lm), d.range, 2)
  l.name = `fire-${kind}`
  l.userData.baseIntensity = l.intensity
  return l
}

/** Set the stage's moon and sky fill from LIGHTS. */
export function applyMoon(sun: THREE.DirectionalLight, hemi: THREE.HemisphereLight, fill = 1): void {
  sun.color.copy(kelvinColor(LIGHTS.moon.kelvin, LIGHTS.moon.blue))
  sun.intensity = moonLux()
  hemi.color.set(LIGHTS.skyFill.sky)
  hemi.groundColor.set(LIGHTS.skyFill.ground)
  hemi.intensity = moonLux() * LIGHTS.skyFill.share * fill
}

// ---- Tone mapping and eye adaptation (Step 14) ----

export type ToneName = 'aces' | 'agx' | 'neutral'
export const TONE_MAPPERS: Record<ToneName, THREE.ToneMapping> = {
  aces: THREE.ACESFilmicToneMapping,
  agx: THREE.AgXToneMapping,
  neutral: THREE.NeutralToneMapping,
}

/** The chosen tone mapper and how the eye adapts. `?tm=aces|agx|neutral` overrides for comparison shots. */
export const EYE = {
  tone: 'agx' as ToneName,
  /** Exposure for each tone mapper at the reference brightness (each one needs a different level for the same mid grey). */
  exposure: { aces: 1.2, agx: 1.9, neutral: 1.35 } as Record<ToneName, number>,
  /** Illuminance (lux, after gains) at which the base exposure is used. */
  refLux: 5,
  /** 0 = no adaptation, 1 = full (every scene ends up the same brightness). Real eyes are partial. */
  strength: 0.4,
  /** Limits on the adapted exposure, as a multiple of the base. */
  min: 0.6, max: 1.8,
  /** Seconds to adapt (time constant). */
  seconds: 1.5,
}

/** A light the eye sees: position plus intensity (candela). */
export interface SeenLight { position: THREE.Vector3; intensity: number; visible?: boolean }

/** Rough illuminance at point `p` (lux): moon + sky fill + the inverse-square of each fire light. */
export function luxAt(p: THREE.Vector3, fires: SeenLight[], moon = moonLux() * (1 + LIGHTS.skyFill.share)): number {
  let lux = moon
  for (const f of fires) {
    if (f.visible === false) continue
    const d2 = Math.max(1, f.position.distanceToSquared(p))
    lux += f.intensity / d2
  }
  return lux
}

/** Exposure the eye wants at `lux`, as a multiple of the base exposure. */
export function adaptTarget(lux: number): number {
  const m = Math.pow(EYE.refLux / Math.max(0.01, lux), EYE.strength)
  return Math.min(EYE.max, Math.max(EYE.min, m))
}

/** Eases exposure toward the target; on tiers without adaptation it stays fixed. */
export class EyeAdapt {
  value = 1
  enabled: boolean
  constructor(enabled: boolean) { this.enabled = enabled }
  update(lux: number, dt: number): number {
    if (!this.enabled) return (this.value = 1)
    const t = adaptTarget(lux)
    this.value += (t - this.value) * (1 - Math.exp(-dt / EYE.seconds))
    return this.value
  }
  /** Jump straight to the target (on entering or teleporting). */
  snap(lux: number): number { return (this.value = this.enabled ? adaptTarget(lux) : 1) }
}

/** The tone mapper in use (address override for comparisons). */
export function toneName(search = typeof location === 'undefined' ? '' : location.search): ToneName {
  const q = new URLSearchParams(search).get('tm') as ToneName | null
  return q && q in TONE_MAPPERS ? q : EYE.tone
}

/** Set the renderer's tone mapper and base exposure. */
export function applyTone(r: THREE.WebGLRenderer, name = toneName()): number {
  r.toneMapping = TONE_MAPPERS[name]
  r.toneMappingExposure = EYE.exposure[name]
  return EYE.exposure[name]
}
