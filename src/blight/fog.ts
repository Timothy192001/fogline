// Fog you can feel (Step 19). Three's distance fog gets three additions, patched into its fog shader chunk once
// when Blighthold starts (only Blighthold runs on this page, so the patch never touches Fogline):
//  - height fog: thick in the first metres above the ground, thin on the wall-walk, thicker still in the fields and
//    the marsh (areas in FOG.areas), integrated along each view ray;
//  - light in the fog (High/Ultra): the glow of the nearest real fire lights scattered by the fog, worked out exactly
//    along each ray (the inverse-square integral has a closed form), and a forward-scattered glow toward the moon;
//  - Low/Medium get camera-facing glow sprites around fires instead (fire.ts).
// The values live in shared uniform arrays added to every built-in material, so updating them once a frame
// updates every material. The fog also thickens wave by wave (fogForWave).
import * as THREE from 'three'

export const FOG = {
  /** Base distance fog density (FogExp2) and how much each wave adds, up to `maxDensity`. */
  density: 0.026,
  perWave: 0.0025,
  maxDensity: 0.05,
  /** Height fog: ground level (m), how fast it thins with height (per m), and how much thicker it is at the ground. */
  base: 0,
  falloff: 0.55,
  ground: 2.2,
  /** Areas with thicker ground fog (x0, x1, z0, z1, multiplier); everywhere else 1. Layout: THORNWICK_LAYOUT.md. */
  areas: [
    { name: 'fields', x0: -200, x1: 200, z0: -200, z1: -14, mul: 1.6 },
    { name: 'marsh', x0: 50, x1: 110, z0: -140, z1: -90, mul: 2.6 },
  ],
  /** Light in the fog: how much the fires light it (High/Ultra; times the fog density) and the moon's forward glow. */
  scatter: 0.0022,
  moonGlow: 0.1,
  /** Forward-scatter sharpness for the moon glow (Henyey-Greenstein g). */
  moonG: 0.7,
}

/** Fog density for a wave (1 = first). */
export function fogForWave(n: number): number {
  return Math.min(FOG.maxDensity, FOG.density + FOG.perWave * Math.max(0, n - 1))
}

/** The ground fog multiplier for a point (areas overlap: the largest wins). */
export function areaMul(x: number, z: number): number {
  let m = 1
  for (const a of FOG.areas) if (x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) m = Math.max(m, a.mul)
  return m
}

/** Mean of exp(-k * (y - base)) along a ray from height y0 to y1 (y clamped at the ground). */
export function meanHeightTerm(y0: number, y1: number): number {
  const k = FOG.falloff
  const a = Math.max(0, y0 - FOG.base), b = Math.max(0, y1 - FOG.base)
  if (Math.abs(b - a) < 0.01) return Math.exp(-k * a)
  return (Math.exp(-k * a) - Math.exp(-k * b)) / (k * (b - a))
}

/** How much fog (0..1) lies between `cam` and `p`, as the shader works it out (for tests and gameplay checks). */
export function fogAmount(cam: THREE.Vector3, p: THREE.Vector3, density: number): number {
  const d = cam.distanceTo(p)
  const mul = areaMul((cam.x + p.x) / 2, (cam.z + p.z) / 2)
  const od = density * density * d * d * (1 + FOG.ground * mul * meanHeightTerm(cam.y, p.y))
  return 1 - Math.exp(-od)
}

/** Glow (unitless) the fog adds along a ray of length `len` from `o` in direction `dir` from a point light. */
export function inscatter(o: THREE.Vector3, dir: THREE.Vector3, len: number, light: THREE.Vector3): number {
  const op = o.clone().sub(light)
  const b = dir.dot(op), c = op.lengthSq()
  const h = Math.sqrt(Math.max(c - b * b, 1e-4))
  return (Math.atan((len + b) / h) - Math.atan(b / h)) / h
}

/** The shared uniforms (array values are shared by reference between every material's copy). */
export const FOG_UNIFORMS = {
  bfParams: { value: [new THREE.Vector4(FOG.base, FOG.falloff, FOG.ground, 0)] },
  bfLights: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) },
  bfLightCol: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) },
  bfMoon: { value: [new THREE.Vector4(0, 1, 0, 0)] },
  bfMoonCol: { value: [new THREE.Vector3(0.6, 0.66, 0.8)] },
}

const glslNum = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(v))

/** GLSL: the area multiplier, written out from FOG.areas. */
function areaGlsl(): string {
  return FOG.areas.map((a) => `if (p.x >= ${glslNum(a.x0)} && p.x <= ${glslNum(a.x1)} && p.y >= ${glslNum(a.z0)} && p.y <= ${glslNum(a.z1)}) m = max(m, ${glslNum(a.mul)});`).join('\n      ')
}

/** Shared GLSL for the fog functions (also used by the night sky shader). */
export function fogGlsl(): string {
  return /* glsl */ `
    uniform vec4 bfParams[1];
    uniform vec4 bfLights[4];
    uniform vec3 bfLightCol[4];
    uniform vec4 bfMoon[1];
    uniform vec3 bfMoonCol[1];
    float bfArea(vec2 p) {
      float m = 1.0;
      ${areaGlsl()}
      return m;
    }
    float bfMeanHeight(float y0, float y1) {
      float k = max(bfParams[0].y, 1e-3);
      float a = max(0.0, y0 - bfParams[0].x), b = max(0.0, y1 - bfParams[0].x);
      if (abs(b - a) < 0.01) return exp(-k * a);
      return (exp(-k * a) - exp(-k * b)) / (k * (b - a));
    }
    // light the fog adds along the ray (cam -> cam + dir * len): fires (exact inverse-square integral) + moon glow
    vec3 bfInscatter(vec3 cam, vec3 dir, float len, float fogAmt) {
      vec3 add = vec3(0.0);
      for (int i = 0; i < 4; i++) {
        vec4 L = bfLights[i];
        if (L.w <= 0.0) continue;
        vec3 op = cam - L.xyz;
        float b = dot(dir, op), c = dot(op, op);
        float h = sqrt(max(c - b * b, 1e-4));
        float s = (atan((len + b) / h) - atan(b / h)) / h;
        // denser fog near the ground scatters more
        float near = 1.0 + bfParams[0].z * exp(-bfParams[0].y * max(0.0, L.y - bfParams[0].x));
        add += bfLightCol[i] * L.w * s * near * bfParams[0].w; // scattering grows with the fog's density
      }
      float mu = dot(dir, bfMoon[0].xyz), g = ${glslNum(FOG.moonG)};
      float hg = (1.0 - g * g) / pow(max(1e-3, 1.0 + g * g - 2.0 * g * mu), 1.5) / 12.566;
      add += bfMoonCol[0] * bfMoon[0].w * hg * fogAmt;
      return add; // linear light: the tone mapper rolls it off like everything else
    }
    // the glow in the colours this pass writes: linear into buffers, tone mapped + sRGB when drawn straight to the screen
    vec3 bfToOutput(vec3 c) {
      #ifdef TONE_MAPPING
        return sRGBTransferOETF(vec4(toneMapping(c), 1.0)).rgb;
      #else
        return c;
      #endif
    }`
}

let installed = false

/** Patch three's fog chunks and add the shared uniforms to every built-in material (once per page). */
export function installFog(): void {
  if (installed) return
  installed = true
  const C = THREE.ShaderChunk as Record<string, string>
  C.fog_pars_vertex = `#ifdef USE_FOG
    varying float vFogDepth;
    varying vec3 vBfWorld;
  #endif`
  C.fog_vertex = `#ifdef USE_FOG
    vFogDepth = - mvPosition.z;
    vBfWorld = (inverse(viewMatrix) * vec4(mvPosition.xyz, 1.0)).xyz;
  #endif`
  C.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor;
    varying float vFogDepth;
    varying vec3 vBfWorld;
    #ifdef FOG_EXP2
      uniform float fogDensity;
    #else
      uniform float fogNear;
      uniform float fogFar;
    #endif
    ${fogGlsl()}
  #endif`
  C.fog_fragment = `#ifdef USE_FOG
    #ifdef FOG_EXP2
      vec3 bfRay = vBfWorld - cameraPosition;
      float bfLen = length(bfRay);
      float bfOd = fogDensity * fogDensity * bfLen * bfLen
        * (1.0 + bfParams[0].z * bfArea((cameraPosition.xz + vBfWorld.xz) * 0.5) * bfMeanHeight(cameraPosition.y, vBfWorld.y));
      float fogFactor = 1.0 - exp(-bfOd);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
      gl_FragColor.rgb += bfToOutput(bfInscatter(cameraPosition, bfRay / max(bfLen, 1e-3), bfLen, fogFactor)) * gl_FragColor.a;
    #else
      float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
    #endif
  #endif`
  for (const lib of Object.values(THREE.ShaderLib)) {
    if (lib.uniforms && 'fogColor' in lib.uniforms) Object.assign(lib.uniforms, FOG_UNIFORMS)
  }
}

/** Feed this frame's fog lights. `lights` are the real fire lights (nearest first); shafts=false turns their glow off. */
export function setFogLights(lights: THREE.PointLight[], moonDir: THREE.Vector3, moonStrength: number, shafts: boolean, density: number): void {
  const u = FOG_UNIFORMS
  u.bfParams.value[0].set(FOG.base, FOG.falloff, FOG.ground, density)
  for (let i = 0; i < 4; i++) {
    const l = lights[i]
    if (!shafts || !l || l.intensity <= 0) { u.bfLights.value[i].set(0, 0, 0, 0); continue }
    const p = l.getWorldPosition(new THREE.Vector3())
    u.bfLights.value[i].set(p.x, p.y, p.z, l.intensity * FOG.scatter)
    u.bfLightCol.value[i].set(l.color.r, l.color.g, l.color.b)
  }
  u.bfMoon.value[0].set(moonDir.x, moonDir.y, moonDir.z, moonStrength * FOG.moonGlow)
}

/** Turn every fog light off (leaving Thornwick). */
export function clearFogLights(): void {
  for (const v of FOG_UNIFORMS.bfLights.value) v.set(0, 0, 0, 0)
  FOG_UNIFORMS.bfMoon.value[0].w = 0
}
