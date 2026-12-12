// Realism Stage 4 (REALISM_PROGRESS.md): Fogline's soldiers and zombies, closer to real people and real dead.
// Layered on top of graphics pass 2 (look-people.ts, which every character shares); this adds what differs per
// figure and per kind:
// - living skin: light bleeds a little past the shadow line with a warm red tint, as it does through real skin
//   (a wrapped-diffuse subsurface approximation; strength per tier, 0 on Low);
// - dead skin: no warm bleed, a grey-green pallor and darker blotches (zombies);
// - eyes: wet and glossy on the living, clouded milky on the dead;
// - every figure its own: skin tone and pallor, how dirty, how faded the uniform is, and (zombies) old blood
//   soaked into the collar, chest and cuffs. Values per character, so their .lod/.far meshes match.
// Patches are chained after whatever is already there and keyed per kind; per-figure values are uniforms.
import * as THREE from 'three'
import type { Character } from '../engine/character.ts'

export const FLESH = {
  /** Subsurface strength per tier (living skin). */
  sss: { low: 0, medium: 0.55, high: 0.75 } as Record<string, number>,
  /** How far light wraps past the shadow line (0..1) and the colour it picks up. */
  wrap: 0.45,
  sssColor: [1.0, 0.32, 0.22] as [number, number, number],
}

const shared = { uSss: { value: FLESH.sss.medium } }
/** Follow the quality tier (no recompile: a uniform). */
export function setFleshTier(tier: string): void { shared.uSss.value = FLESH.sss[tier] ?? FLESH.sss.medium }

export type FleshKind = 'living' | 'dead'
interface Figure {
  uTone: { value: THREE.Vector3 }; uPallor: { value: number }; uDirt: { value: number }
  uFade: { value: number }; uBlood: { value: number }; uSeed: { value: number }
}

let seedN = 1
const rnd = (s: number) => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }

/** Per-figure values, made once per character and kept on its root. */
function figureOf(c: Character, kind: FleshKind): Figure {
  const have = c.root.userData.flesh as Figure | undefined
  if (have) return have
  const s = seedN++ * 1.618
  const r = (k: number) => rnd(s + k * 7.3)
  // skin tone: a spread of light-to-ruddy (living) or grey-to-sallow (dead), as multipliers on the modelled skin
  const tone = kind === 'living'
    ? new THREE.Vector3(0.92 + r(1) * 0.16, 0.9 + r(2) * 0.12, 0.88 + r(3) * 0.12)
    : new THREE.Vector3(0.56 + r(1) * 0.12, 0.6 + r(2) * 0.1, 0.48 + r(3) * 0.1) // dull grey-yellow-green, not chalk
  const f: Figure = {
    uTone: { value: tone },
    uPallor: { value: kind === 'living' ? r(4) * 0.15 : 0.45 + r(4) * 0.35 },
    uDirt: { value: kind === 'living' ? 0.3 + r(5) * 0.6 : 0.6 + r(5) * 0.4 },
    uFade: { value: r(6) * (kind === 'living' ? 0.35 : 0.55) },
    uBlood: { value: kind === 'living' ? 0 : 0.35 + r(7) * 0.65 },
    uSeed: { value: r(8) * 100 },
  }
  c.root.userData.flesh = f
  return f
}

const NOISE = /* glsl */ `
  uniform float uSss, uPallor, uDirt, uFade, uBlood, uSeed; uniform vec3 uTone;
  float lf_h(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float lf_n(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(lf_h(i), lf_h(i + vec3(1,0,0)), f.x), mix(lf_h(i + vec3(0,1,0)), lf_h(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(lf_h(i + vec3(0,0,1)), lf_h(i + vec3(1,0,1)), f.x), mix(lf_h(i + vec3(0,1,1)), lf_h(i + vec3(1,1,1)), f.x), f.y), f.z);
  }`

type Part = 'skin' | 'outfit' | 'eyes' | 'other'
const partOf = (m: THREE.Material): Part => (/eyes/.test(m.name) ? 'eyes' : /skin/.test(m.name) ? 'skin' : /outfit/.test(m.name) ? 'outfit' : 'other')

/** The direct-light loop with a subsurface term for skin: light wraps past the terminator, tinted warm. */
function sssLights(): string {
  const C = THREE.ShaderChunk.lights_physical_pars_fragment
  const at = 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );'
  if (!C.includes(at)) return '#include <lights_physical_pars_fragment>' // three changed: leave skin as it is
  return C.replace(at, `${at}
    {
      float lfNL = dot( geometryNormal, directLight.direction );
      float lfWrap = saturate( ( lfNL + ${FLESH.wrap.toFixed(2)} ) / ${(1 + FLESH.wrap).toFixed(2)} ) - saturate( lfNL );
      reflectedLight.directDiffuse += directLight.color * lfWrap * uSss * vec3(${FLESH.sssColor.map((v) => v.toFixed(2)).join(', ')}) * BRDF_Lambert( material.diffuseColor );
    }`)
}

function patch(m: THREE.Material, kind: FleshKind, fig: Figure): void {
  const std = m as THREE.MeshStandardMaterial
  if (!std.isMeshStandardMaterial || m.userData.flesh) return
  const part = partOf(m)
  if (part === 'other') return
  m.userData.flesh = true
  if (part === 'eyes') {
    // wet eyes catch a sharp highlight; dead ones are clouded over
    std.roughness = kind === 'living' ? 0.06 : 0.35
    std.metalness = 0
    if (kind === 'dead') std.color.lerp(new THREE.Color(0xb9c0c4), 0.55)
    std.needsUpdate = true
    return
  }
  const prev = m.onBeforeCompile.bind(m)
  const prevKey = m.customProgramCacheKey.bind(m)
  m.onBeforeCompile = (sh, r) => {
    prev(sh, r)
    Object.assign(sh.uniforms, fig, shared)
    // rest-pose position for the stains (look-people.ts declares vBind too; ours is separate so either can go)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLfBind;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLfBind = position;')
    let f = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLfBind;\n' + NOISE)
    const body = part === 'skin'
      ? `{
          float lfN = lf_n(vLfBind * 11.0 + uSeed) * 0.6 + lf_n(vLfBind * 33.0 + uSeed) * 0.4;
          diffuseColor.rgb *= uTone;
          float lfG = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          // pallor: toward a grey-green (dead) or simply paler (cold, living)
          vec3 lfPale = ${kind === 'dead' ? 'vec3(lfG * 0.92, lfG * 1.0, lfG * 0.9)' : 'vec3(lfG * 1.04, lfG, lfG * 0.98)'};
          diffuseColor.rgb = mix(diffuseColor.rgb, lfPale, uPallor);
          ${kind === 'dead' ? 'diffuseColor.rgb *= 1.0 - 0.35 * smoothstep(0.55, 0.85, lfN); // mottling, livid blotches' : ''}
          diffuseColor.rgb *= 1.0 - 0.3 * uDirt * smoothstep(0.5, 0.8, lf_n(vLfBind * 7.0 + uSeed + 4.0)); // grime
        }`
      : `float lfB = 0.0;
        {
          float lfN = lf_n(vLfBind * 8.0 + uSeed);
          float lfG = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          // faded cloth: less colour, a touch lighter, in patches
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lfG) * 1.12, uFade * (0.55 + 0.45 * lfN));
          diffuseColor.rgb *= 1.0 - 0.25 * uDirt * smoothstep(0.45, 0.8, lf_n(vLfBind * 5.0 + uSeed + 9.0));
          // old blood soaked in from the collar down the chest, plus a few splashes anywhere (uBlood is 0 on the living)
          // (the collar band only near the middle of the body: arms held out stay mostly clean)
          float lfTop = smoothstep(1.3, 1.42, vLfBind.y) * (1.0 - smoothstep(1.5, 1.58, vLfBind.y)) * (1.0 - smoothstep(0.12, 0.22, abs(vLfBind.x)));
          float lfEdge = lf_n(vLfBind * 9.0 + uSeed + 2.0) * 0.75 + 0.25 * lf_n(vLfBind * 31.0);
          lfB = lfTop * smoothstep(0.5, 0.62, lfEdge + (1.0 - uBlood) * -0.15)
              + smoothstep(0.8, 0.86, lf_n(vLfBind * 6.0 + uSeed + 5.0)) * 0.8;
          lfB = clamp(lfB * (0.4 + 0.6 * uBlood) * step(0.001, uBlood), 0.0, 0.9); // none on the living
          // dried blood: near black-brown, a little red where it is thick
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.05, 0.025, 0.015), vec3(0.07, 0.018, 0.01), lfEdge), lfB);
        }`
    f = f.replace('#include <map_fragment>', '#include <map_fragment>\n' + body)
    if (part === 'skin' && kind === 'living') f = f.replace('#include <lights_physical_pars_fragment>', sssLights())
    // dried blood is dull (a gloss would mirror the fires as a pink wash)
    if (part === 'outfit') f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.95, lfB);')
    sh.fragmentShader = f
  }
  m.customProgramCacheKey = () => `${prevKey()}|flesh-${kind}-${part}`
  m.needsUpdate = true
}

/** Give a character its own flesh and wear (safe to call again: new .lod/.far meshes get patched, others skipped). */
export function applyFlesh(c: Character, kind: FleshKind): void {
  const fig = figureOf(c, kind)
  c.root.traverse((o) => {
    const m = (o as THREE.Mesh).material
    if (!m) return
    for (const mat of Array.isArray(m) ? m : [m]) patch(mat, kind, fig)
  })
}
