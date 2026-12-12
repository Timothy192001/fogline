// Realism Stage 3: surface quality for Blighthold's textured materials, one shader patch, tier-switched.
// - Macro variation: large soft patches of darker / lighter colour across the world (no two metres of mud alike).
// - Roughness variation: some patches a little glossier, some duller (damp vs dry).
// - Anti-tiling (Medium up): the colour and ORM maps are sampled twice, the second time turned and scaled, and
//   blended by a world noise, so the photo's repeat stops showing as a grid across the fields.
// - Second ground (Medium up, ground only): a leaf-strewn mud set blended in where the vertex weight `surfB` says
//   (fields, hedgerows, under trees), with a noisy edge.
// - Micro detail (High/Ultra): the material's own normal map again at ~5x frequency, only near the camera.
// - Rough-surface sheen: dry mud and plaster no longer glow white when you look toward the moon (all tiers).
// No extra draw calls or geometry. Low gets the first two only (no extra texture reads).
import * as THREE from 'three'

export interface SurfaceOpts {
  /** Macro colour variation, 0..0.5 (0.3 = patches from 0.7x to 1.18x). */
  macro: number
  /** Roughness variation, 0..0.5. */
  rough: number
  /** Sample twice to hide the tile repeat (Medium up). */
  anti?: boolean
  /** Micro detail normal strength (High/Ultra). */
  detail?: number
  /** Grazing shine of the rough parts (specular F90, 0..1; 1 = three's default). Dry mud, plaster and thatch
   *  scatter light in their own tiny shadows, so they don't mirror the moon at low angles the way three's default
   *  does; smooth (wet) parts keep the full shine. */
  sheen?: number
}

export interface SurfaceTier { anti: boolean; detail: boolean; blend: boolean }
export const SURFACE_TIERS: Record<string, SurfaceTier> = {
  low: { anti: false, detail: false, blend: false },
  medium: { anti: true, detail: false, blend: true },
  high: { anti: true, detail: true, blend: true },
  ultra: { anti: true, detail: true, blend: true },
}

interface SurfData {
  u: {
    uSurfMacro: { value: number }; uSurfRough: { value: number }; uSurfDetail: { value: number }; uSurfF90: { value: number }
    uSurfMap2: { value: THREE.Texture | null }; uSurfNrm2: { value: THREE.Texture | null }; uSurfOrm2: { value: THREE.Texture | null }
    uSurf2Scale: { value: number }; uSurf2Tint: { value: THREE.Color }
  }
}

const NOISE = /* glsl */ `
varying vec3 vSurfW;
#ifdef SURF_BLEND
  varying float vSurfB;
  uniform sampler2D uSurfMap2; uniform sampler2D uSurfNrm2; uniform sampler2D uSurfOrm2;
  uniform float uSurf2Scale; uniform vec3 uSurf2Tint;
#endif
uniform float uSurfMacro; uniform float uSurfRough; uniform float uSurfDetail; uniform float uSurfF90;
float sfHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float sfNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(sfHash(i), sfHash(i + vec2(1.0, 0.0)), u.x), mix(sfHash(i + vec2(0.0, 1.0)), sfHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
vec2 sfTurn(vec2 uv) { return mat2(0.8, -0.6, 0.6, 0.8) * uv * 0.57 + vec2(0.31, 0.17); }
`

const MAP = /* glsl */ `
vec2 sfP = vSurfW.xz + vSurfW.y * vec2(0.7, -0.4);
float sfN = sfNoise(sfP * 0.06) * 0.6 + sfNoise(sfP * 0.19 + 7.3) * 0.4;
float sfT = smoothstep(0.3, 0.7, sfNoise(sfP * 0.11 + 3.1));
float sfB = 0.0;
#ifdef SURF_BLEND
  sfB = smoothstep(0.35, 0.65, vSurfB + (sfNoise(sfP * 0.23 + 1.7) - 0.5) * 0.8 + (sfNoise(sfP * 0.9 + 4.4) - 0.5) * 0.25);
#endif
#ifdef USE_MAP
  vec4 sfC = texture2D(map, vMapUv);
  #ifdef SURF_ANTI
    sfC = mix(sfC, texture2D(map, sfTurn(vMapUv)), sfT);
  #endif
  #ifdef SURF_BLEND
    sfC = mix(sfC, texture2D(uSurfMap2, vMapUv * uSurf2Scale) * vec4(uSurf2Tint, 1.0), sfB);
  #endif
  diffuseColor *= sfC;
#endif
diffuseColor.rgb *= mix(1.0 - uSurfMacro, 1.0 + uSurfMacro * 0.6, sfN);
`

const ROUGH = /* glsl */ `
float roughnessFactor = roughness;
#ifdef USE_ROUGHNESSMAP
  vec4 texelRoughness = texture2D(roughnessMap, vRoughnessMapUv);
  #ifdef SURF_ANTI
    texelRoughness = mix(texelRoughness, texture2D(roughnessMap, sfTurn(vRoughnessMapUv)), sfT);
  #endif
  #ifdef SURF_BLEND
    texelRoughness = mix(texelRoughness, texture2D(uSurfOrm2, vRoughnessMapUv * uSurf2Scale), sfB);
  #endif
  roughnessFactor *= texelRoughness.g;
#endif
roughnessFactor = clamp(roughnessFactor * mix(1.0 - uSurfRough, 1.0 + uSurfRough * 0.5, sfNoise(sfP * 0.37 + 11.0)), 0.04, 1.0);
`

const NORMAL = /* glsl */ `
#ifdef USE_NORMALMAP_TANGENTSPACE
  vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
  #if defined(SURF_ANTI) && defined(SURF_DETAIL)
    mapN = mix(mapN, texture2D(normalMap, sfTurn(vNormalMapUv)).xyz * 2.0 - 1.0, sfT);
  #endif
  #ifdef SURF_BLEND
    mapN = mix(mapN, texture2D(uSurfNrm2, vNormalMapUv * uSurf2Scale).xyz * 2.0 - 1.0, sfB);
  #endif
  mapN.xy *= normalScale;
  #ifdef SURF_DETAIL
    float sfFade = 1.0 - smoothstep(5.0, 16.0, length(vViewPosition));
    vec3 sfD = texture2D(normalMap, vNormalMapUv * 4.7 + vec2(0.13, 0.41)).xyz * 2.0 - 1.0;
    mapN.xy += sfD.xy * uSurfDetail * sfFade;
  #endif
  normal = normalize(tbn * mapN);
#else
  #include <normal_fragment_maps>
#endif
`

/** Patch a material (once). `tier` picks which parts run; the second ground is switched on by `setSecond`. */
export function applySurface(mat: THREE.MeshStandardMaterial, tier: string, o: SurfaceOpts): void {
  if (mat.userData.surf) return
  const T = SURFACE_TIERS[tier] ?? SURFACE_TIERS.medium
  const data: SurfData = {
    u: {
      uSurfMacro: { value: o.macro }, uSurfRough: { value: o.rough }, uSurfDetail: { value: o.detail ?? 0 }, uSurfF90: { value: o.sheen ?? 1 },
      uSurfMap2: { value: null }, uSurfNrm2: { value: null }, uSurfOrm2: { value: null },
      uSurf2Scale: { value: 1 }, uSurf2Tint: { value: new THREE.Color(1, 1, 1) },
    },
  }
  mat.userData.surf = data
  mat.userData.surfBlend = T.blend
  mat.defines = { ...(mat.defines ?? {}) }
  if (T.anti && o.anti) mat.defines.SURF_ANTI = ''
  if (T.detail && (o.detail ?? 0) > 0) mat.defines.SURF_DETAIL = ''
  const prev = mat.onBeforeCompile
  mat.onBeforeCompile = (s, r) => {
    prev.call(mat, s, r)
    Object.assign(s.uniforms, data.u)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSurfW;\n#ifdef SURF_BLEND\nattribute float surfB;\nvarying float vSurfB;\n#endif')
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 sfW = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            sfW = instanceMatrix * sfW;
          #endif
          vSurfW = (modelMatrix * sfW).xyz;
          #ifdef SURF_BLEND
            vSurfB = surfB;
          #endif
        }`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + NOISE)
      .replace('#include <map_fragment>', MAP)
      .replace('#include <roughnessmap_fragment>', ROUGH)
      .replace('#include <normal_fragment_maps>', NORMAL)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90 = mix(1.0, uSurfF90, smoothstep(0.45, 0.9, roughnessFactor));')
  }
  const key = mat.customProgramCacheKey.bind(mat)
  mat.customProgramCacheKey = () => key() + '|surf'
  mat.needsUpdate = true
}

/** True if this material takes a second ground set on this tier. */
export function wantsSecond(mat: THREE.Material): boolean {
  return !!mat.userData.surf && !!mat.userData.surfBlend
}

/** Give a patched material its second ground set (leaf mud). The mesh needs a `surfB` vertex attribute (0..1). */
export function setSecond(mat: THREE.MeshStandardMaterial, col: THREE.Texture, nrm: THREE.Texture, orm: THREE.Texture, scale: number, tint: THREE.Color): void {
  const d = mat.userData.surf as SurfData | undefined
  if (!d || !mat.userData.surfBlend) return
  d.u.uSurfMap2.value = col; d.u.uSurfNrm2.value = nrm; d.u.uSurfOrm2.value = orm
  d.u.uSurf2Scale.value = scale
  d.u.uSurf2Tint.value.copy(tint)
  if (mat.defines?.SURF_BLEND === undefined) { mat.defines = { ...(mat.defines ?? {}), SURF_BLEND: '' }; mat.needsUpdate = true }
}
