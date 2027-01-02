import * as THREE from 'three'
import type { Surface } from './asylum.ts'
import { PUDDLES, mirrorPars, mirrorRipple, mirrorSurface } from './puddles.ts'

export interface AsylumMaps {
  plaster: THREE.Texture
  plasterNormal: THREE.Texture
  timber: THREE.Texture
  timberNormal: THREE.Texture
}

// Each patch works in metres and sets four things: albedo in diffuseColor,
// `rough`, `relief` (tangent-space slope to add) and `flat` (0..1, how much
// standing water hides the scanned normal map).
const helpers = /* glsl */ `
  varying vec2 vMetres;
  uniform sampler2D decay;
  float luma(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
`

/** Oil paint over plaster. It blisters off in sheets, most of all where the
 * wet gets in, and leaves a raised lip at the edge. */
const plaster = /* glsl */ `
  float peelField(vec2 p) {
    return 0.62 * texture2D(decay, p * 0.21).r + 0.38 * texture2D(decay, p * 0.83 + 0.37).g;
  }

  // Approximate the pixel as a box filter. Projecting it onto a linear
  // field gives variance |gradient|^2/12, unchanged when the camera rolls.
  float pixelVariance(float value) {
    vec2 gradient = vec2(dFdx(value), dFdy(value));
    return dot(gradient, gradient) / 12.0;
  }
  // The derivative of a smoothstep ramp has variance width^2/20. Add
  // the pixel variance and widen around the original midpoint.
  float paintRamp(float x, float width, float variance) {
    float halfWidth = 0.5 * sqrt(width * width + 20.0 * variance);
    return smoothstep(-halfWidth, halfWidth, x - 0.5 * width);
  }
`
const plasterSurface = /* glsl */ `
  vec2 p = vMetres;
  float grit = clamp(luma(texture2D(map, vMapUv).rgb) / 0.13, 0.35, 1.7);
  #ifdef OVERHEAD
    float damp = texture2D(decay, p * 0.11 + 0.6).b;
    float threshold = 0.6 - 0.2 * smoothstep(0.45, 0.8, damp);
    float run = 0.0, soot = 0.35;
  #else
    float high = smoothstep(2.3, 3.5, p.y), low = 1.0 - smoothstep(1.1, 1.75, p.y);
    float damp = max(high, low);
    float threshold = 0.62 - 0.13 * damp;
    // Rust-brown runs, long in y and fading as they fall.
    float run = smoothstep(0.52, 0.86, texture2D(decay, vec2(p.x * 0.8, p.y * 0.05)).b)
      * smoothstep(1.0, 3.3, p.y + 0.8 * texture2D(decay, p.xx * 0.7).r);
    float soot = 0.55 * high + 0.5 * low;
  #endif
  float field = peelField(p);
  float edge = field - threshold;
  float variance = pixelVariance(edge);
  float bare = paintRamp(edge, 0.018, variance);
  float lip = max(0.0, paintRamp(edge + 0.05, 0.05, variance) - bare);
  const float e = 0.008;
  vec2 slope = vec2(peelField(p + vec2(e, 0.0)), peelField(p + vec2(0.0, e))) - field;
  vec2 relief = -slope * lip * 26.0;

  float crack = texture2D(decay, p * 0.31 + 0.13).b + 0.12 * texture2D(decay, p * 2.3).r;
  // A symmetric smoothstep hairline has variance 2r^2/15 and area r.
  // Reduce its peak as it widens so cracks keep the same total darkness.
  float line = crack - 0.6;
  const float radius = 0.004;
  float across = sqrt(radius * radius + 7.5 * pixelVariance(line));
  crack = radius / across * (1.0 - smoothstep(0.0, across, abs(line)))
    * smoothstep(0.5, 0.62, texture2D(decay, p * 0.43 + 0.71).r);
  float grime = smoothstep(0.35, 0.95, texture2D(decay, p * 0.47 + 0.2).g);

  vec3 paint = vec3(0.225, 0.205, 0.145) * mix(1.0, grit, 0.3) * (1.0 + 0.25 * lip);
  vec3 under = vec3(0.115, 0.098, 0.078) * grit;
  vec3 tone = mix(paint, under, bare);
  tone *= 1.0 - 0.45 * grime;
  tone = mix(tone, tone * vec3(0.42, 0.29, 0.17), run * 0.85);
  tone *= 1.0 - soot * (0.4 + 0.5 * texture2D(decay, p * 0.6).g);
  tone *= 1.0 - 0.7 * crack;
  diffuseColor.rgb *= tone;
  float rough = mix(0.5 + 0.25 * grime, 0.95, bare) - 0.14 * run;
  float flat_ = 0.0;
`

/** Half-metre chequered tiles: no two quite level, some cracked, with worn
 * glaze down the middle and black water in the low spots. */
const tiles = /* glsl */ `
  float tileHash(vec2 t) { return fract(sin(dot(t, vec2(41.3, 289.1))) * 9371.7); }
`
const tileSurface = /* glsl */ `
  vec2 p = vMetres;
  vec2 cell = floor(p * 2.0), f = fract(p * 2.0);
  float h = tileHash(cell), k = tileHash(cell + 17.0);
  vec2 side = min(f, 1.0 - f) * 0.5; // metres to the nearest joint
  vec2 px = fwidth(p) + 0.0005;
  vec2 joints = 1.0 - smoothstep(vec2(0.003), vec2(0.003) + px, side);
  float joint = max(joints.x, joints.y);
  // The joint shrinks below a pixel in the distance. Fade it, don't alias.
  float near = 1.0 - smoothstep(0.004, 0.02, max(px.x, px.y));
  joint *= mix(0.25, 1.0, near);

  float grit = clamp(luma(texture2D(map, vMapUv).rgb) / 0.13, 0.35, 1.7);
  float cloud = texture2D(decay, p * 0.17).r, fine = texture2D(decay, p * 1.3).g;
  float dirt = smoothstep(0.3, 0.9, 0.55 * cloud + 0.45 * fine + 0.16 * smoothstep(0.8, 2.1, abs(p.x)));
  float water = smoothstep(0.57, 0.68, texture2D(decay, p * 0.13 + 0.41).b + 0.1 * (fine - 0.5));

  float vein = texture2D(decay, p * 0.9 + h * 7.0).b;
  float crack = step(0.74, k) * (1.0 - smoothstep(0.0, 0.007 + fwidth(vein), abs(vein - 0.5))) * near;

  vec3 glaze = mix(vec3(0.034, 0.032, 0.028), vec3(0.185, 0.165, 0.122), mod(cell.x + cell.y, 2.0));
  glaze *= (0.72 + 0.5 * h) * mix(1.0, grit, 0.35);
  vec3 tone = mix(glaze, vec3(0.062, 0.052, 0.038) * grit, 0.72 * dirt);
  tone = mix(tone, vec3(0.018, 0.016, 0.013), max(joint, crack) * 0.85);
  tone *= 1.0 - 0.5 * water;
  diffuseColor.rgb *= tone;
  vec2 toJoint = sign(f - 0.5) * smoothstep(0.012, 0.003, side) * near;
  vec2 relief = (vec2(h, k) - 0.5) * 0.045 + toJoint * 0.3;
  relief *= 1.0 - 0.85 * water;
  float flat_ = water;
  float rough = mix(0.36 + 0.4 * dirt, 0.9, max(joint, crack));
  rough = mix(rough, 0.09, water);
`

/** Dark varnish, worn through to grey wood along the raised grain. */
const woodSurface = /* glsl */ `
  float grain = luma(texture2D(map, vMapUv).rgb);
  float worn = smoothstep(0.6, 0.95, texture2D(decay, vMetres * 0.6).r + 0.5 * (grain - 0.12));
  vec3 tone = mix(vec3(0.24, 0.125, 0.066), vec3(0.42, 0.33, 0.25), worn) * grain;
  diffuseColor.rgb *= tone;
  vec2 relief = vec2(0.0);
  float flat_ = 0.0;
  float rough = mix(0.44, 0.85, worn);
`

// Compress only the hotspot reflected by the ward. A rising threshold leaves
// the beam unchanged down the hall. The ratio preserves hue, and applying it
// before the cookie and shadow map keeps their full contrast. Point lights
// (including muzzle flash) and the renderer's exposure are untouched.
export function meterBeam(source: string) {
  return source
    .replace('#include <lights_pars_begin>', /* glsl */ `
      #include <lights_pars_begin>
      #if NUM_SPOT_LIGHTS > 0
        void wardSpot(const in SpotLight lamp, const in vec3 p, out IncidentLight light) {
          getSpotLightInfo(lamp, p, light);
          vec3 delta = lamp.position - p;
          float knee = 3.0 + 0.7 * dot(delta, delta);
          float peak = max3(light.color);
          // Unit slope at the knee, smoothly approaching knee + 3.
          float excess = max(peak - knee, 0.0);
          light.color *= (knee + 3.0 * excess / (3.0 + excess)) / max(knee, peak);
        }
      #endif
    `)
    .replace('#include <lights_fragment_begin>', /* glsl */ `
      // A half-sphere cone is the flashlight's bounce (modules/bounce.ts). It
      // stands for a patch as wide as the beam, so spread its reflection by
      // half that angle, or wet tiles mirror a hard white dot.
      // Lambert materials (the dust off a bullet hole) have no roughness.
      #ifdef STANDARD
        float ownRoughness = material.roughness;
        #define getSpotLightInfo(lamp, p, light) wardSpot(lamp, p, light); \\
          material.roughness = lamp.coneCos < 0.01 ? min(1.0, sqrt(ownRoughness * ownRoughness + 0.2)) : ownRoughness
      #else
        #define getSpotLightInfo wardSpot
      #endif
      #include <lights_fragment_begin>
      #undef getSpotLightInfo
      #ifdef STANDARD
        material.roughness = ownRoughness;
      #endif
    `)
}

function surface(name: string, maps: { map: THREE.Texture; normalMap: THREE.Texture }, noise: THREE.Texture,
  functions: string, body: string, options: { normal: number; overhead?: boolean }) {
  const material = new THREE.MeshStandardMaterial({
    name, ...maps, vertexColors: true, normalScale: new THREE.Vector2(options.normal, options.normal),
  })
  if (options.overhead) material.defines = { ...material.defines, OVERHEAD: '' }
  material.customProgramCacheKey = () => `bodycam-asylum-${name}`
  material.onBeforeCompile = shader => {
    shader.uniforms.decay = { value: noise }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMetres;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMetres = uv;')
    shader.fragmentShader = meterBeam(shader.fragmentShader)
      .replace('#include <common>', `#include <common>\n${helpers}${functions}`)
      .replace('#include <map_fragment>', body)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
        mapN.xy = mapN.xy * normalScale * (1.0 - 0.92 * flat_) + relief;
        normal = normalize(tbn * mapN);
      `)
  }
  return material
}

/** Let the wet parts of the floor show what modules/puddles.ts draws for them.
 * Until it does, `mirrorLevel` is 0 and the floor looks as it always has. */
function reflective(material: THREE.MeshStandardMaterial) {
  const compile = material.onBeforeCompile
  const uniforms = material.userData.mirror = {
    mirror: { value: null }, mirrorLevel: { value: 0 }, rings: { value: new Float32Array(PUDDLES.rings * 4) },
  }
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMirror;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvMirror = gl_Position.xyw;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${mirrorPars}`)
      .replace('float roughnessFactor = rough;', `${mirrorRipple}\nfloat roughnessFactor = rough;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${mirrorSurface}`)
  }
  return material
}

/** Colours are linear reflectance. */
export function asylumMaterials(maps: AsylumMaps, noise: THREE.Texture): Record<Surface, THREE.MeshStandardMaterial> {
  const scan = { map: maps.plaster, normalMap: maps.plasterNormal }
  const timber = { map: maps.timber, normalMap: maps.timberNormal }
  const plain = (r: number, g: number, b: number, roughness: number, metalness = 0) => {
    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color().setRGB(r, g, b), roughness, metalness, vertexColors: true,
    })
    material.onBeforeCompile = shader => { shader.fragmentShader = meterBeam(shader.fragmentShader) }
    return material
  }
  return {
    wall: surface('wall', scan, noise, plaster, plasterSurface, { normal: 0.9 }),
    ceiling: surface('ceiling', scan, noise, plaster, plasterSurface, { normal: 0.9, overhead: true }),
    floor: reflective(surface('floor', scan, noise, tiles, tileSurface, { normal: 0.35 })),
    wood: surface('wood', timber, noise, '', woodSurface, { normal: 0.55 }),
    iron: plain(0.075, 0.066, 0.056, 0.55, 0.35),
    glass: plain(0.012, 0.014, 0.013, 0.14),
    paper: plain(0.26, 0.235, 0.175, 0.95),
  }
}
