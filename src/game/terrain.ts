// Terrain pass (Dec 14, TERRAIN_PLAN in REALISM_PROGRESS.md): the WW1 field made to match the Blender concept render
// (tools/terrain/concept.py). Two parts, both loaded a few seconds after Play with the other photo sets:
//
// - Ground: the shared mud material blends in two more Poly Haven (CC0) sets by where it is: wet, glossy mud down in
//   the hollows, shell holes and trench floors (map.ts darkens their vertex colour), and withered grass in patches
//   behind the line and far out where the shelling thins, never in the hollows or on slopes. The base mud gets a broad
//   light/dark variation so its 1.5 m tile stops repeating. 4 more textures (1K JPG), no extra draw calls.
// - Props baked in Blender (public/eras/modern/scans/fl_field.glb, tools/terrain/kit.py): shell-shattered tall trees
//   across no-man's-land, broken fences of the old fields, ruined farmhouses looming out of the fog far out and
//   behind the lines. Each prop kind is merged into one static mesh per material (4 draw calls in all).
//   Not solid: bullets and zombies pass them, as with the stumps (gameplay is unchanged).
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { outsideHeight, T } from './map.ts'
import { RUIN } from './rules/ruin.ts'

type Tier = 'low' | 'medium' | 'high'

export const TERRAIN = {
  /** Tiling of the extra ground sets (m per repeat). */
  wetTile: 2.5,
  grassTile: 2.0,
  /** Shattered tall trees by tier; broken fence sections; ruined houses (x, z, yaw, which). */
  snags: { low: 8, medium: 16, high: 26 } as Record<Tier, number>,
  fences: { low: 4, medium: 10, high: 14 } as Record<Tier, number>,
  /** Outside the line's ends (|x| > 100, where no zombie walks) and behind the lines, so they loom out of the fog. */
  ruins: [[-112, -58, 0.3, 0], [116, -80, -0.5, 1], [-108, -104, 1.1, 1], [-74, 72, 0.5, 1], [62, 84, -0.4, 0]] as [number, number, number, number][],
  /** Night tint on the baked props' own photo colour. */
  tint: 0x8a8078,
}

const base = (): string => (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './'
const loader = new THREE.TextureLoader()
function tex(name: string, srgb: boolean): THREE.Texture {
  const t = loader.load(`${base()}textures/${name}.jpg`)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  return t
}

/**
 * Blend wet mud and withered grass into the ground material. Call after look.ts's wetten() has hooked the material
 * (this reads its world position / normal varyings and runs before its wet darkening and puddles).
 */
export function terrainGround(m: THREE.MeshStandardMaterial): void {
  const u = {
    tWetC: { value: tex('tr_wet_col', true) }, tWetN: { value: tex('tr_wet_nor', false) },
    tGrsC: { value: tex('tr_grass_col', true) }, tGrsN: { value: tex('tr_grass_nor', false) },
  }
  const W = (1 / TERRAIN.wetTile).toFixed(4), G = (1 / TERRAIN.grassTile).toFixed(4)
  const prev = m.onBeforeCompile
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r)
    if (!sh.fragmentShader.includes('vLookW')) return // not hooked by look.ts: leave it as it was
    Object.assign(sh.uniforms, u)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tWetC, tWetN, tGrsC, tGrsN;
        float trHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 15731.743); }
        float trNoise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 w = f * f * (3.0 - 2.0 * f);
          return mix(mix(trHash(i), trHash(i + vec2(1, 0)), w.x), mix(trHash(i + vec2(0, 1)), trHash(i + vec2(1, 1)), w.x), w.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 trUv = vLookW.xz;
        float trN = trNoise(trUv * 0.07) * 0.6 + trNoise(trUv * 0.23 + 3.0) * 0.4;
        float trHollow = 0.0;
        #ifdef USE_COLOR
          trHollow = clamp((0.7 - vColor.r) / 0.26, 0.0, 1.0); // map.ts darkens the ground in the hollows
        #endif
        float trWet = smoothstep(0.38, 0.78, trHollow * 0.95 + (trN - 0.5) * 0.55);
        if (vLookW.y < -1.3) trWet = max(trWet, 0.8); // trench floors, sumps
        float trUp = smoothstep(0.8, 0.95, vLookN.y);
        float trZ = vLookW.z;
        float trGm = trZ > 3.0 ? smoothstep(3.0, 9.0, trZ) * 0.9 : (trZ < -70.0 ? smoothstep(-70.0, -120.0, trZ) * 0.6 : 0.1);
        float trGrass = smoothstep(0.58, 0.74, trN + (trGm - 0.5) * 0.85) * (1.0 - trWet) * trUp * step(-1.2, vLookW.y);
        // broad light/dark patches so the 1.5 m mud tile stops reading as a repeat
        diffuseColor.rgb *= 0.8 + 0.4 * trNoise(trUv * 0.045 + 11.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * texture2D(tWetC, trUv * ${W}).rgb * 0.8, trWet * 0.85);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * texture2D(tGrsC, trUv * ${G}).rgb * vec3(0.9, 0.92, 0.78), trGrass);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.45, trWet * 0.7);
        roughnessFactor = mix(roughnessFactor, 0.97, trGrass);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        #ifdef USE_NORMALMAP_TANGENTSPACE
          vec3 trNm = mix(mapN, (texture2D(tWetN, trUv * ${W}).xyz * 2.0 - 1.0) * vec3(1.1, 1.1, 1.0), trWet * 0.85);
          trNm = mix(trNm, texture2D(tGrsN, trUv * ${G}).xyz * 2.0 - 1.0, trGrass);
          normal = normalize(tbn * trNm);
        #endif`)
  }
  const key = m.customProgramCacheKey?.bind(m)
  m.customProgramCacheKey = () => `${key ? key() : ''}|terrain`
  m.needsUpdate = true
}

function mulberry(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Keep clear of: the wire lines, the ruined farm (Step 25), the tank and the wagon, the trench and its lip. */
function clear(x: number, z: number, pad: number): boolean {
  if (T.wire.some((w) => Math.abs(z - w) < 1.6 + pad)) return false
  if (x > RUIN.x0 - 4 - pad && x < RUIN.x1 + 4 + pad && z > RUIN.z0 - 4 - pad && z < RUIN.z1 + 4 + pad) return false
  if (Math.hypot(x - 17, z + 41) < 8 + pad || Math.hypot(x + 11, z + 31) < 6 + pad) return false
  return z < -26 || z > 46
}

/** Load the Blender-baked props and add them (merged per material). Resolves with the meshes added. */
export async function placeFieldKit(scene: THREE.Scene, tier: Tier, alive: () => boolean = () => true): Promise<THREE.Mesh[]> {
  let g: { scene: THREE.Group }
  try { g = await new GLTFLoader().loadAsync(`${base()}eras/modern/scans/fl_field.glb`) } catch (e) { console.warn('field kit', e); return [] }
  if (!alive()) return []
  g.scene.updateMatrixWorld(true)
  // each prop: its pieces in its own space (centred, foot at y 0), by material
  const kinds = new Map<string, Map<THREE.Material, THREE.BufferGeometry[]>>()
  for (const node of g.scene.children) {
    const inv = new THREE.Matrix4().makeTranslation(-node.position.x, -node.position.y, -node.position.z)
    const by = new Map<THREE.Material, THREE.BufferGeometry[]>()
    node.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const geo = m.geometry.clone().applyMatrix4(inv.clone().multiply(m.matrixWorld))
      for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k)
      const l = by.get(m.material as THREE.Material) ?? []
      l.push(geo.index ? geo.toNonIndexed() : geo)
      by.set(m.material as THREE.Material, l)
    })
    kinds.set(node.name, by)
  }
  const r = mulberry(1914)
  const poses: [string, THREE.Matrix4][] = []
  const pose = (x: number, y: number, z: number, yaw: number, s: number, tx = 0, tz = 0) =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tx, yaw, tz, 'YXZ')), new THREE.Vector3(s, s, s))
  for (let i = 0, n = 0; i < 400 && n < TERRAIN.snags[tier]; i++) {
    const x = -115 + r() * 230, z = -28 - r() * 100
    if (!clear(x, z, 0)) continue
    poses.push([['snag_a', 'snag_b', 'snag_c'][n % 3], pose(x, outsideHeight(x, z) - 0.15, z, r() * 6.3, 0.8 + r() * 0.5, (r() - 0.5) * 0.12, (r() - 0.5) * 0.12)]); n++
  }
  for (let i = 0, n = 0; i < 400 && n < TERRAIN.fences[tier]; i++) {
    const x = -100 + r() * 200, z = -30 - r() * 70
    if (!clear(x, z, 3)) continue
    const yaw = r() * 6.3
    // stand the section on the ground at its middle; tip it with the slope a little
    poses.push(['fence', pose(x, outsideHeight(x, z) - 0.05, z, yaw, 1, (r() - 0.5) * 0.1, (r() - 0.5) * 0.1)]); n++
  }
  for (const [x, z, yaw, k] of TERRAIN.ruins) poses.push([k ? 'ruin_b' : 'ruin_a', pose(x, outsideHeight(x, z) - 0.2, z, yaw, 1)])
  // merge each material's copies into one static mesh
  const out: THREE.Mesh[] = []
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>()
  for (const [kind, m4] of poses) for (const [mat, l] of kinds.get(kind) ?? []) {
    const list = byMat.get(mat) ?? []
    for (const geo of l) list.push(geo.clone().applyMatrix4(m4))
    byMat.set(mat, list)
  }
  for (const [mat, list] of byMat) {
    const geo = mergeGeometries(list, false)
    for (const x of list) x.dispose()
    if (!geo) continue
    const sm = mat as THREE.MeshStandardMaterial
    sm.color.multiply(new THREE.Color(TERRAIN.tint))
    sm.envMapIntensity = 0.3
    const mesh = new THREE.Mesh(geo, sm)
    mesh.name = 'field-kit'
    mesh.receiveShadow = true
    mesh.castShadow = false // the phone budget: far, in the fog
    mesh.matrixAutoUpdate = false
    scene.add(mesh); out.push(mesh)
  }
  for (const by of kinds.values()) for (const l of by.values()) for (const x of l) x.dispose()
  return out
}
