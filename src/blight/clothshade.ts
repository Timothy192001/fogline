// Step 48: cloth shading. The forge's outfit material (mh_outfit: one baked colour + fold normal atlas per figure)
// becomes a MeshPhysicalMaterial with sheen, so wool gets a soft fuzzy rim of light in moonlight and linen stays flat,
// and gets the fabric library's weave (Step 47) on top of the baked folds: a tiny bump from the weave, mapped three
// ways (triplanar) on the bind pose so it is at real scale and moves with the cloth, faded out with distance.
// Low keeps the forge's plain material. Each figure's outfit is one fabric for now (Step 52's layered kit gives each
// garment its own); boots (below CLOTH.bootY) get leather grain, polish and no sheen instead (Step 49).
import * as THREE from 'three'
import type { TierName } from './tiers.ts'
import { FABRICS, type FabricName } from './fabric.ts'
import { texTierFor, type SetName, type TextureSets } from './textures.ts'

// ---- tuning ----
export const CLOTH = {
  /** Tiers that get the physical cloth; the weave bump's strength per tier (0 = none). */
  tiers: ['medium', 'high', 'ultra'] as TierName[],
  weave: { low: 0, medium: 0.6, high: 1, ultra: 1 } as Record<TierName, number>,
  /** Sheen roughness per fabric family (wool's fuzz is broad, linen's faint lustre narrower). */
  sheenRough: { linen: 0.35, wool: 0.6, felt: 0.75, gambeson: 0.4, hessian: 0.5 } as Record<string, number>,
  /** Sheen colour: the fabric's tint lifted toward white by this much (fibres catch the light paler than the dye). */
  sheenLift: 0.45,
  weaveDepth: 0.00035,  // m, height of the weave bump
  fadeNear: 0.6,        // full weave up to this distance (m)
  fadeFar: 3.0,         // none from here (no shimmer far away)
  bootY: 0.42,          // m above the feet (bind pose): below this the outfit is boots, no cloth shading
  bootSoft: 0.06,       // blend over this height
  bootTile: 0.4,        // m per repeat of the leather grain on boots (Step 49)
  bootGrainDepth: 0.0003, // m
  bootPolish: 0.65,     // boots' roughness multiplier (worn shine)
}
/** Each figure's outfit fabric (by cast id prefix, first match wins). */
export const CLOTH_OF: [RegExp, FabricName][] = [
  [/^watch_|^player_|stand_villager/, 'wool_broadcloth'],
  [/shambler_broad|bloater|dead_heavy/, 'wool_felted'],
  [/^survivor_(smith|tanner)/, 'wool_broadcloth'],
  [/.*/, 'linen_undyed'],
]
// ----------------

export function clothOf(id: string): FabricName {
  for (const [re, f] of CLOTH_OF) if (re.test(id)) return f
  return 'linen_undyed'
}
export const clothTier = (tier: TierName): boolean => CLOTH.tiers.includes(tier)
/** The family of a fabric (its sheen roughness). */
export function family(name: FabricName): string { return name.split('_')[0] }
/** Sheen amount, colour (linear) and roughness for a fabric. */
export function sheenOf(name: FabricName): { sheen: number; color: THREE.Color; rough: number } {
  const f = FABRICS[name]
  const color = new THREE.Color(f.tint).lerp(new THREE.Color(1, 1, 1), CLOTH.sheenLift)
  return { sheen: f.sheen, color, rough: CLOTH.sheenRough[family(name)] ?? 0.5 }
}
/** Texture sets the given figures' fabrics need (load these once, then pass their colour maps as `weaves`). */
export function weaveSets(ids: string[]): SetName[] { return [...new Set(ids.map((i) => FABRICS[clothOf(i)].set))] }

const VERT = /* glsl */ `
varying vec3 vBfClothP;
varying vec3 vBfClothN;
`
const FRAG = /* glsl */ `
uniform sampler2D bfWeave;
uniform sampler2D bfBootTex; // Step 49: leather grain for the boots
uniform vec3 bfWeaveK; // strength, 1/tile (per m), feet y
varying vec3 vBfClothP;
varying vec3 vBfClothN;
vec3 bfClothPerturb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir ) {
  vec3 vSigmaX = dFdx( surf_pos );
  vec3 vSigmaY = dFdy( surf_pos );
  vec3 R1 = cross( vSigmaY, surf_norm );
  vec3 R2 = cross( surf_norm, vSigmaX );
  float fDet = dot( vSigmaX, R1 ) * faceDir;
  vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
  return normalize( abs( fDet ) * surf_norm - vGrad );
}
float bfBoot() { return smoothstep( ${(CLOTH.bootY - CLOTH.bootSoft).toFixed(3)}, ${CLOTH.bootY.toFixed(3)}, vBfClothP.y - bfWeaveK.z ); }
`
const APPLY = /* glsl */ `
{
  float fade = bfWeaveK.x * bfBoot() * ( 1.0 - smoothstep( ${CLOTH.fadeNear.toFixed(2)}, ${CLOTH.fadeFar.toFixed(2)}, length( vViewPosition ) ) );
  if ( fade > 0.001 ) {
    vec3 bw = pow( abs( normalize( vBfClothN ) ), vec3( 4.0 ) );
    bw /= dot( bw, vec3( 1.0 ) );
    vec3 p = vBfClothP * bfWeaveK.y;
    float w = texture2D( bfWeave, p.zy ).g * bw.x + texture2D( bfWeave, p.xy ).g * bw.z + texture2D( bfWeave, p.xz ).g * bw.y;
    float h = fade * ( w - 0.5 ) * ${CLOTH.weaveDepth.toExponential(3)};
    normal = bfClothPerturb( - vViewPosition, normal, vec2( dFdx( h ), dFdy( h ) ), faceDirection );
  }
  // Step 49: boots are leather: its grain instead of the weave
  float fb = bfWeaveK.x * ( 1.0 - bfBoot() ) * ( 1.0 - smoothstep( ${CLOTH.fadeNear.toFixed(2)}, ${CLOTH.fadeFar.toFixed(2)}, length( vViewPosition ) ) );
  if ( fb > 0.001 ) {
    vec3 bw = pow( abs( normalize( vBfClothN ) ), vec3( 4.0 ) );
    bw /= dot( bw, vec3( 1.0 ) );
    vec3 p = vBfClothP * ${(1 / CLOTH.bootTile).toFixed(3)};
    float g = texture2D( bfBootTex, p.zy ).g * bw.x + texture2D( bfBootTex, p.xy ).g * bw.z + texture2D( bfBootTex, p.xz ).g * bw.y;
    float h = fb * ( g - 0.5 ) * ${CLOTH.bootGrainDepth.toExponential(3)};
    normal = bfClothPerturb( - vViewPosition, normal, vec2( dFdx( h ), dFdy( h ) ), faceDirection );
  }
}
`
// Step 49: boots polished (lower roughness) and without the cloth's sheen
const BOOT_ROUGH = `roughnessFactor *= mix( 1.0, ${CLOTH.bootPolish.toFixed(2)}, 1.0 - bfBoot() );`
const BOOT_SHEEN = `#ifdef USE_SHEEN\nmaterial.sheenColor *= bfBoot();\n#endif`

const made = new WeakMap<THREE.Material, Map<string, THREE.MeshPhysicalMaterial>>()

/** The physical cloth version of a forge outfit material (shared by every figure that shares the source). */
export function clothMaterial(src: THREE.MeshStandardMaterial, fabric: FabricName, tier: TierName, weave: THREE.Texture | null, feetY = 0, lod = false, boot: THREE.Texture | null = null): THREE.MeshPhysicalMaterial {
  const key = `${fabric}|${tier}|${lod ? 1 : 0}|${weave ? weave.uuid : ''}|${feetY.toFixed(3)}|${boot ? boot.uuid : ''}`
  let byKey = made.get(src)
  if (!byKey) made.set(src, (byKey = new Map()))
  const hit = byKey.get(key)
  if (hit) return hit
  const m = new THREE.MeshPhysicalMaterial()
  THREE.MeshStandardMaterial.prototype.copy.call(m, src)
  m.userData = { ...src.userData, bfCloth: fabric }
  const s = sheenOf(fabric)
  m.sheen = s.sheen
  m.sheenColor.copy(s.color)
  m.sheenRoughness = s.rough
  const k = lod ? 0 : CLOTH.weave[tier]
  if (k > 0 && weave && !(typeof location !== 'undefined' && new URLSearchParams(location.search).has('noweave'))) {
    const uni = { bfWeave: { value: weave }, bfBootTex: { value: boot ?? weave }, bfWeaveK: { value: new THREE.Vector3(k, 1 / FABRICS[fabric].tile, feetY) } }
    m.userData.bfClothUniforms = uni
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uni)
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + VERT)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBfClothP = position;\nvBfClothN = normal;')
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + FRAG)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + APPLY)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + BOOT_ROUGH)
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + BOOT_SHEEN)
    }
    m.customProgramCacheKey = () => '|bfcloth2'
  }
  byKey.set(key, m)
  return m
}

/** Give a figure's outfit the cloth shading. `weaves` maps a fabric set to its colour map (loaded by the caller).
 *  Call before anything else chains onto the outfit material (grime, probes, shadows). Returns meshes changed. */
export function applyCloth(root: THREE.Object3D, id: string, tier: TierName, weaves: Partial<Record<SetName, THREE.Texture>> = {}, fabric: FabricName = clothOf(id)): number {
  if (!clothTier(tier)) return 0
  root.updateMatrixWorld(true)
  let n = 0
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh
    if (!mesh.isSkinnedMesh) return
    const src = mesh.material as THREE.MeshStandardMaterial
    if (Array.isArray(src) || !src.isMeshStandardMaterial || (src as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial || !/^mh_outfit/.test(src.name)) return
    const g = mesh.geometry
    if (!g.boundingBox) g.computeBoundingBox()
    const feetY = g.boundingBox!.min.y
    mesh.material = clothMaterial(src, fabric, tier, weaves[FABRICS[fabric].set] ?? null, feetY, /_lod|_far/.test(mesh.name), weaves.fab_leather ?? null)
    n++
  })
  return n
}

/** Load the weave colour maps these figures' fabrics need (once per TextureSets; cached there). */
export async function loadWeaves(sets: TextureSets, ids: string[], tier: TierName, extra: FabricName[] = []): Promise<Partial<Record<SetName, THREE.Texture>>> {
  if (!clothTier(tier) || CLOTH.weave[tier] <= 0) return {}
  const names = [...new Set([...weaveSets(ids), ...extra.map((f) => FABRICS[f].set), 'fab_leather' as SetName])]
  const out: Partial<Record<SetName, THREE.Texture>> = {}
  await Promise.all(names.map(async (n) => { out[n] = (await sets.load(n, texTierFor(tier))).col }))
  return out
}
