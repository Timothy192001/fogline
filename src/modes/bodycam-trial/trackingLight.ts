// Estimate direct illumination at an anchor using Three's punctual-light
// attenuation. No ambient fill, surface normals or shadow-map readback.
export function directLight(intensity: number, distance: number, range: number, decay: number) {
  const cutoff = range > 0 ? Math.max(0, 1 - (distance / range) ** 4) ** 2 : 1
  return intensity * cutoff / Math.max(0.01, distance ** decay)
}

export function spotWeight(cosine: number, angle: number, penumbra: number) {
  const edge = Math.cos(angle)
  if (cosine <= edge) return 0
  const core = Math.cos(angle * (1 - penumbra))
  if (cosine >= core) return 1
  const t = (cosine - edge) / (core - edge)
  return t * t * (3 - 2 * t)
}

/** Linear light passed by one byte of a spotlight cookie. sRGB textures are
 * decoded by the sampler before they multiply the light, so match that. */
export function cookieLevel(byte: number, srgb: boolean) {
  const c = Math.min(1, Math.max(0, byte / 255))
  if (!srgb) return c
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

// The weak overlap of two distant sconces at spawn shouldn't reveal a
// target. Once acquired, tolerate a dimmer beam edge and brief wrist shake.
// Pass Infinity for a new candidate so it never inherits another lock.
export function lockOpacity(light: number, secondsSinceLit: number) {
  if (light >= (secondsSinceLit === Infinity ? 0.35 : 0.24)) return 1
  return Math.max(0, 1 - secondsSinceLit / 0.12)
}
