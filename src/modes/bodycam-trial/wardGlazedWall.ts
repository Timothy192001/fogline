import { HALL, RIBS } from './asylum.ts'

// Hall metres. The ribs cover the cut ends. Keep the origin at the rail
// so the first course is level even across separate wall panels.
export const BAY = {
  x: HALL.wall, bottom: HALL.dado, top: HALL.height, far: RIBS[2], near: RIBS[1],
  tolerance: 0.001, inward: -0.999,
} as const

export const COURSE = {
  width: 0.19, height: 0.095, offset: 0.5, halfJoint: 0.003,
  filterRadius: 0.72, fullDetail: 0.003, noDetail: 0.021,
} as const

const c = COURSE
const surface = /* glsl */ `
  // Take derivatives on the continuous plane, before branching, wrapping
  // or staggering. A row change would otherwise look like a 95 mm pixel.
  vec2 wardUV = vWard.zy - vec2(${BAY.far}, ${BAY.bottom});
  vec2 wardPixel = max(fwidth(wardUV), vec2(0.0001));
  float wardRough = -1.0;
  if (abs(vWard.x - ${BAY.x}) < ${BAY.tolerance} && vWard.w < ${BAY.inward} &&
      vWard.z >= ${BAY.far} && vWard.z <= ${BAY.near} &&
      vWard.y > ${BAY.bottom} && vWard.y <= ${BAY.top}) {
    const vec2 pitch = vec2(${c.width}, ${c.height});
    vec2 grid = wardUV / pitch;
    grid.x += mod(floor(grid.y), 2.0) * ${c.offset};
    vec2 cell = floor(grid);
    vec2 local = fract(grid) - 0.5;
    vec2 side = (0.5 - abs(local)) * pitch;

    // Integrate BOTH sides of each strip. A subpixel joint loses contrast
    // without gaining area. Blend to mean mortar coverage at grazing angles.
    vec2 radius = ${c.filterRadius} * wardPixel;
    vec2 strip = smoothstep(-radius, radius, side + ${c.halfJoint})
               - smoothstep(-radius, radius, side - ${c.halfJoint});
    vec2 resolved = 1.0 - smoothstep(vec2(0.22), vec2(0.5), wardPixel / pitch);
    resolved.x *= resolved.y;
    strip = mix(${2 * c.halfJoint} / pitch, strip, resolved);
    float joint = strip.x + strip.y - strip.x * strip.y;
    float detail = 1.0 - smoothstep(${c.fullDetail}, ${c.noDetail}, max(wardPixel.x, wardPixel.y));

    // Stable kiln colour, slight tilt per tile and sparse scallops knocked
    // out of a long edge. Reuse the plaster's filtered dirt and mineral grain.
    vec3 seed = fract(cell.xyx * vec3(0.1031, 0.1030, 0.0973));
    seed += dot(seed, seed.yzx + 33.33);
    vec3 kiln = fract((seed.xxy + seed.yzz) * seed.zyx);
    float variation = resolved.x * (kiln.x - 0.5);
    vec2 chip = vec2(local.x * pitch.x - (kiln.y - 0.5) * 0.14,
                     (0.5 - sign(kiln.x - 0.5) * local.y) * pitch.y);
    float cut = abs(chip.x + chip.y * variation) * 0.56 + chip.y;
    float nick = step(0.935, kiln.z) * detail *
      (1.0 - smoothstep(0.009, 0.013 + wardPixel.y, cut + 0.003 * (grit - 1.0)));

    float dirt = clamp(0.55 * grime + 0.42 * run + 0.25 * soot, 0.0, 1.0);
    vec3 cream = vec3(0.41, 0.372, 0.263) * (1.0 + 0.19 * variation);
    cream *= (1.0 - 0.44 * dirt) * mix(1.0, grit, 0.095);
    cream = mix(cream, vec3(0.165, 0.112, 0.073) * grit, nick);
    vec3 mortar = vec3(0.072, 0.069, 0.061) * (1.0 - 0.48 * dirt) * mix(1.0, grit, 0.34);
    tone = mix(cream, mortar, joint);

    // A shallow crown and rolled shoulder turn the reflection on each face.
    // The recessed bed is matte. Lose the sharp normal before it can sparkle.
    vec2 bevel = 1.0 - smoothstep(vec2(${c.halfJoint}), vec2(0.009), side);
    relief = (local * 0.073 + (kiln.xy - 0.5) * 0.058) * resolved.x;
    relief += sign(local) * bevel * (0.32 * detail);
    relief += nick * vec2(-sign(chip.x), sign(local.y)) * 0.18;
    relief *= 1.0 - joint;
    wardRough = mix(0.29 + 0.17 * dirt + 0.08 * variation + 0.08 * (1.0 - detail),
                    0.91, max(nick, joint));
  }
`

// Intercept only the plaster inputs, upstream of vertex tint, metered
// flashlight, light cookies and shadows. Leave other shader variants alone.
export function glaze(shader: { vertexShader: string; fragmentShader: string }) {
  const vertex = '#include <begin_vertex>'
  const tint = 'diffuseColor.rgb *= tone;'
  const rough = 'float roughnessFactor = rough;'
  if (!shader.vertexShader.includes(vertex) || !shader.fragmentShader.includes(tint) ||
      !shader.fragmentShader.includes(rough)) return

  const varying = 'varying vec4 vWard;\n'
  shader.vertexShader = varying + shader.vertexShader.replace(vertex, `${vertex}
    vWard = vec4(position, normal.x);`)
  shader.fragmentShader = varying + shader.fragmentShader
    .replace(tint, surface + tint)
    .replace(rough, `if (wardRough >= 0.0) {
      rough = wardRough;
      flat_ = 1.0;
    }
    ${rough}`)
}
