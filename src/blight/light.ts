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

/** Candela for a bare flame of `lm` lumens, with the night gain. */
export function candela(lm: number): number {
  return (lm / (4 * Math.PI)) * LIGHTS.nightGain
}

/** Moon illuminance as used by the directional light. */
export function moonLux(): number {
  return LIGHTS.moon.lux * LIGHTS.moon.moonGain * LIGHTS.nightGain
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
export function applyMoon(sun: THREE.DirectionalLight, hemi: THREE.HemisphereLight): void {
  sun.color.copy(kelvinColor(LIGHTS.moon.kelvin, LIGHTS.moon.blue))
  sun.intensity = moonLux()
  hemi.color.set(LIGHTS.skyFill.sky)
  hemi.groundColor.set(LIGHTS.skyFill.ground)
  hemi.intensity = moonLux() * LIGHTS.skyFill.share
}
