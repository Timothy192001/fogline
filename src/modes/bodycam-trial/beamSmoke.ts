// Smoke hanging in the flashlight. The haze planes in modules/lighting.ts each
// ask how thick the air is where they cross it. An even answer only greys the
// picture; uneven air is what shows the eye that the beam has a volume.

export const SMOKE = {
  /** Linear light scattered by the whole depth of the beam through average air. */
  glow: 0.15,
  /** Light thins out away from the lamp, which is what draws the shaft up out of
   * the wearer's chest and leaves the far doorways black. Even at `reach` metres. */
  reach: 1.5,
  falloff: 0.8,
  /** What is left in the gaps between the banks. */
  clear: 0.16,
  /** Extra in the thick of a bank. */
  bank: 2,
  /** Repeats per metre. The pattern is 128 random texels across, so these are
   * lumps of roughly 90, 35 and 11 centimetres. */
  scales: [0.0087, 0.023, 0.071],
  weights: [0.56, 0.3, 0.14],
  /** Metres per second. The finer wisps slide through the banks. */
  drift: [[-0.075, 0.022], [-0.036, 0.014], [0.03, 0.045]],
  /** Range of the mixed pattern over which clear air turns to smoke. */
  edge: [0.38, 0.7],
} as const

/** How thick the smoke is for a mixed pattern value, 0 to 1. Average is near 1. */
export function thickness(mix: number): number {
  const [from, to] = SMOKE.edge
  const t = Math.min(1, Math.max(0, (mix - from) / (to - from)))
  return SMOKE.clear + SMOKE.bank * t * t * (3 - 2 * t)
}

/** Brightness of a plane this many metres down the beam. */
export const shaft = (distance: number) => (SMOKE.reach / Math.max(distance, 0.3)) ** SMOKE.falloff

const float = (n: number) => n.toFixed(5)
const vec2 = ([x, y]: readonly number[]) => `vec2(${float(x)}, ${float(y)})`

/** `smoke` reads the turbulence in the beam texture's alpha. */
export const smokeShader = /* glsl */ `
  float shaft(float distance) {
    return pow(${float(SMOKE.reach)} / max(distance, 0.3), ${float(SMOKE.falloff)});
  }
  float smoke(sampler2D pattern, vec3 world, float time) {
    // Shear the slice by depth, so neighbouring planes cut the same bank.
    vec2 at = world.xy + world.z * vec2(0.61, -0.74);
    float mixed = 0.0;
    ${SMOKE.scales.map((scale, i) =>
      `mixed += ${float(SMOKE.weights[i])} * texture2D(pattern, (at + time * ${vec2(SMOKE.drift[i])}) * ${float(scale)}).a;`,
    ).join('\n    ')}
    return ${float(SMOKE.clear)} + ${float(SMOKE.bank)} * smoothstep(${SMOKE.edge.map(float).join(', ')}, mixed);
  }
`
