import { FLASHLIGHT } from './lighting.ts'

/** Perspective shadow depth is affine in 1/distance. A blocker at b casts
 * a penumbra of radius r * (d/b - 1) on a wall at d. Divide by the width
 * of the cone there to get the UV radius per unit of shadow depth. */
export const penumbraScale = FLASHLIGHT.sourceRadius / (2 * Math.tan(FLASHLIGHT.angle))
  * (1 / FLASHLIGHT.shadowNear - 1 / FLASHLIGHT.range)

// Only the body flashlight projects a texture and casts a shadow. Three
// orders these lights first and unrolls the loop before compiling GLSL.
// Keep the partner's unmapped spot and all point lights on the stock path.
export function softenShadows(source: string, lightChunk: string) {
  const lights = lightChunk.replace(
    'getShadow( spotShadowMap', 'wardShadow( UNROLLED_LOOP_INDEX, spotShadowMap')
  if (lights === lightChunk || !source.includes('#include <shadowmap_pars_fragment>')) return source
  return source.replace('#include <lights_fragment_begin>', lights)
    .replace('#include <shadowmap_pars_fragment>', /* glsl */ `
      #include <shadowmap_pars_fragment>
      #if defined(USE_SHADOWMAP) && NUM_SPOT_LIGHT_SHADOWS > 0
        float wardShadow(int index, sampler2D depths, vec2 size, float strength, float bias, float radius, vec4 coord) {
          if (index >= NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS)
            return getShadow(depths, size, strength, bias, radius, coord);
          if (coord.w <= 0.0) return 1.0;
          vec3 p = coord.xyz / coord.w;
          p.z += bias;
          if (any(greaterThan(abs(p * 2.0 - 1.0), vec3(1.0)))) return 1.0;

          // One fixed gather for both contact and spread. Integrate the
          // overlap of each texel with a 1x1 and a 5x5 box so edges slide
          // continuously as the light moves. Only blockers count for depth.
          vec2 at = p.xy * size - 0.5;
          float contact = 0.0, blocked = 0.0, gap = 0.0;
          for (int y = -2; y <= 3; y++) {
            for (int x = -2; x <= 3; x++) {
              vec2 offset = vec2(x, y) - fract(at);
              float depth = unpackRGBAToDepth(texture2D(depths, p.xy + offset / size));
              vec2 dist = abs(offset);
              vec2 tight = max(1.0 - dist, 0.0);
              vec2 wide = clamp(3.0 - dist, 0.0, 1.0);
              float hit = 1.0 - step(p.z, depth);
              float weight = wide.x * wide.y * hit;
              contact += tight.x * tight.y * hit;
              blocked += weight;
              gap += weight * (p.z - depth);
            }
          }
          float spread = gap / max(blocked, 0.0001) * size.x * ${penumbraScale};
          return 1.0 - strength * mix(contact, blocked / 25.0, smoothstep(0.0, 2.5, spread));
        }
      #endif
    `)
}
