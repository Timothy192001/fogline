// Uneven ground round Ridgeway: the town sits in a shallow valley, the land rising into rolling wooded hills from
// its edge outwards. Inside the town (where the roads, blocks and yard are) it is flat, exactly 0. One height
// function, written twice: here for the game (where you and the dead stand, where trees and rocks go) and as GLSL
// for shaders that place things on the GPU (the grass carpet). Both use only sines, so they agree to the millimetre.
// Pure (no three.js), for the tests.

/** Tim: the hills. Flat inside `flat` (m from the middle, on either axis), rising over `rise` m to full height;
 *  full height grows by `grow` m per m further out, up to `max`; `base` lifts the hills above the valley floor. */
export const TERRAIN = { flat: 74, rise: 28, base: 2.2, grow: 0.11, max: 18, mound: 0.45 }

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** Rolling shape, about -1..1. */
export function rolling(x: number, z: number): number {
  return Math.sin(x * 0.031 + 1.3) * Math.sin(z * 0.027 + 0.4) * 0.55
    + Math.sin(x * 0.067 + z * 0.049 + 2.1) * 0.27
    + Math.sin(x * 0.13 - z * 0.11 + 0.7) * 0.12
    + Math.sin(z * 0.21 + x * 0.05 + 4.0) * 0.06
}

/** Ground height (m) at (x, z). */
export function terrainAt(x: number, z: number): number {
  const T = TERRAIN, m = Math.max(Math.abs(x), Math.abs(z))
  if (m <= T.flat) return 0
  const k = smooth(T.flat, T.flat + T.rise, m)
  const amp = Math.min(T.max, T.base + (m - T.flat) * T.grow)
  return Math.max(0, k * (amp * (0.6 + 0.4 * rolling(x, z)) + T.mound * Math.sin(x * 0.37 + 0.5) * Math.sin(z * 0.41 + 1.1))) // and mounds a few metres across
}

/** The same in GLSL: `float terrainAt(vec2 p)`. */
export const TERRAIN_GLSL = /* glsl */ `
  float terrainRolling(vec2 p) {
    return sin(p.x * 0.031 + 1.3) * sin(p.y * 0.027 + 0.4) * 0.55
      + sin(p.x * 0.067 + p.y * 0.049 + 2.1) * 0.27
      + sin(p.x * 0.13 - p.y * 0.11 + 0.7) * 0.12
      + sin(p.y * 0.21 + p.x * 0.05 + 4.0) * 0.06;
  }
  float terrainAt(vec2 p) {
    float m = max(abs(p.x), abs(p.y));
    if (m <= ${TERRAIN.flat.toFixed(2)}) return 0.0;
    float k = smoothstep(${TERRAIN.flat.toFixed(2)}, ${(TERRAIN.flat + TERRAIN.rise).toFixed(2)}, m);
    float amp = min(${TERRAIN.max.toFixed(2)}, ${TERRAIN.base.toFixed(3)} + (m - ${TERRAIN.flat.toFixed(2)}) * ${TERRAIN.grow.toFixed(4)});
    return max(0.0, k * (amp * (0.6 + 0.4 * terrainRolling(p)) + ${TERRAIN.mound.toFixed(3)} * sin(p.x * 0.37 + 0.5) * sin(p.y * 0.41 + 1.1)));
  }`
