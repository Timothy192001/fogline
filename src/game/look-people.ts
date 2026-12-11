// Graphics pass 2 (GRAPHICS_PLAN.md, G9): soldiers and zombies looked like painted plastic. Every character
// material gets, in one shared shader variant per material kind:
// - wool: a fine twill weave layered on the uniform's own normal map, so the serge catches the light;
// - mud: caked on the boots and puttees and splashed up to the knees, dirt blotches over the rest, worked out
//   from the body's rest pose (so it stays put on the cloth while they move);
// - skin: colder and less pink (a cold, wet night), with a little grime;
// - a faint cold moonlit edge on the silhouette, so a figure reads against the dark trench.
// Hooked in through engine/character.ts's setCharacterStyle; other modes don't set it and look as before.
import * as THREE from 'three'
import { setCharacterStyle } from '../engine/character.ts'

export const PEOPLE = {
  /** Mud on the legs (0..1). */
  mud: 0.85,
  /** Mud colour (linear). */
  mudColor: [0.07, 0.055, 0.04] as [number, number, number],
  /** Weave bumpiness on the uniform, and how many times it repeats across the outfit's texture. */
  weave: 0.6,
  weaveRepeat: 40,
  /** Skin colour saturation kept (1 = as modelled). */
  skinSat: 0.7,
  /** Moonlit edge strength. */
  rim: 0.012,
}

/** Shared by every character program: change .value to tune live (fogline.look.people.uRim.value = 0.1). */
export const peopleUniforms = {
  tWeave: { value: null as THREE.Texture | null },
  uWeave: { value: PEOPLE.weave },
  uWeaveRep: { value: PEOPLE.weaveRepeat },
  uMud: { value: PEOPLE.mud },
  uMudCol: { value: new THREE.Vector3(...PEOPLE.mudColor) },
  uSkinSat: { value: PEOPLE.skinSat },
  uRim: { value: PEOPLE.rim },
}

/** A small tiling twill (diagonal ribs crossed by finer threads) as a tangent-space normal map. */
function weaveTexture(): THREE.DataTexture {
  const N = 64, data = new Uint8Array(N * N * 4)
  const h = (x: number, y: number): number => {
    const twill = Math.sin(((x + y) / 8) * Math.PI * 2) // the diagonal rib
    const warp = Math.sin((x / 2) * Math.PI * 2) * 0.25 // individual threads
    const weft = Math.sin((y / 4) * Math.PI * 2) * 0.15
    return twill * 0.6 + warp + weft
  }
  let seed = 7
  const rnd = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (h(x + 1, y) - h(x - 1, y)) * 0.5 + (rnd() - 0.5) * 0.15
    const dy = (h(x, y + 1) - h(x, y - 1)) * 0.5 + (rnd() - 0.5) * 0.15
    const l = Math.hypot(dx, dy, 1)
    data.set([Math.round((-dx / l * 0.5 + 0.5) * 255), Math.round((-dy / l * 0.5 + 0.5) * 255), Math.round((1 / l * 0.5 + 0.5) * 255), 255], (y * N + x) * 4)
  }
  const t = new THREE.DataTexture(data, N, N)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

const NOISE = /* glsl */ `
  varying vec3 vBind;
  uniform float uMud, uSkinSat, uRim; uniform vec3 uMudCol;
  float lp_h(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float lp_n(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(lp_h(i), lp_h(i + vec3(1,0,0)), f.x), mix(lp_h(i + vec3(0,1,0)), lp_h(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(lp_h(i + vec3(0,0,1)), lp_h(i + vec3(1,0,1)), f.x), mix(lp_h(i + vec3(0,1,1)), lp_h(i + vec3(1,1,1)), f.x), f.y), f.z);
  }`

type Kind = 'outfit' | 'skin' | 'other'
const kindOf = (m: THREE.Material): Kind => (/outfit/.test(m.name) ? 'outfit' : /skin/.test(m.name) ? 'skin' : 'other')

function style(m: THREE.Material): void {
  const std = m as THREE.MeshStandardMaterial
  if (!std.isMeshStandardMaterial) return
  const kind = kindOf(m)
  if (kind === 'other') return // eyes, brows, lashes, hair: as they are
  const weave = kind === 'outfit' && !!std.normalMap
  const prev = m.onBeforeCompile.bind(m)
  const prevKey = m.customProgramCacheKey.bind(m)
  m.onBeforeCompile = (sh, r) => {
    prev(sh, r)
    Object.assign(sh.uniforms, peopleUniforms)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBind;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position;')
    let f = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + NOISE + (weave ? '\nuniform sampler2D tWeave; uniform float uWeave, uWeaveRep;' : ''))
    // rest-pose dirt: n = blotchy noise, mud rises from the boots with a ragged edge
    const dirt = kind === 'outfit'
      ? `float lpN = lp_n(vBind * 9.0) * 0.6 + lp_n(vBind * 27.0) * 0.4;
         float lpMud = (1.0 - smoothstep(0.1, 0.6, vBind.y + (lpN - 0.5) * 0.3)) * uMud;
         diffuseColor.rgb = mix(diffuseColor.rgb, uMudCol * (0.75 + 0.6 * lpN), lpMud * 0.8);
         diffuseColor.rgb *= 1.0 - 0.22 * smoothstep(0.5, 0.85, lp_n(vBind * 6.0 + 3.1));`
      : `float lpN = lp_n(vBind * 14.0) * 0.6 + lp_n(vBind * 40.0) * 0.4;
         float lpMud = 0.0;
         float lpG = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
         diffuseColor.rgb = mix(vec3(lpG), diffuseColor.rgb, uSkinSat) * vec3(0.93, 0.92, 0.9);
         diffuseColor.rgb *= 1.0 - 0.25 * smoothstep(0.55, 0.9, lpN);`
    f = f.replace('#include <map_fragment>', '#include <map_fragment>\n' + dirt)
    f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.97, lpMud * 0.6);' + (kind === 'outfit' ? '\nroughnessFactor = max(roughnessFactor, vBind.y < 0.22 ? 0.55 : 0.88); // wool and webbing are matte (boots: leather)' : ''))
    if (weave) {
      f = f.replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale;\nmapN.xy += (texture2D(tWeave, vNormalMapUv * uWeaveRep).xy * 2.0 - 1.0) * uWeave * (1.0 - lpMud);')
    }
    // cold moonlit edge (front faces only: the cloth-inside shading darkens the back faces)
    f = f.replace('#include <opaque_fragment>', `if (gl_FrontFacing) {
        float lpF = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
        outgoingLight += vec3(0.55, 0.65, 0.85) * pow(lpF, 5.0) * uRim;
      }
      #include <opaque_fragment>`)
    sh.fragmentShader = f
  }
  m.customProgramCacheKey = () => `${prevKey()}|people-${kind}${weave ? 'w' : ''}`
  m.needsUpdate = true
}

/** Turn the character look on (once; before characters load). */
export function stylePeople(): typeof peopleUniforms {
  if (!peopleUniforms.tWeave.value) peopleUniforms.tWeave.value = weaveTexture()
  setCharacterStyle(style)
  return peopleUniforms
}
