// Bench-only since Realism stage 13: play dresses the knight and the Watch with kit.ts (main's kit: outermost layer per
// region, rigid pieces); this fitted kit dresses bench figures (`&kit=`) and keeps the clearance checks.
// Step 52: the Layered Kit. Clothing and armour in slots and layers, worn over the forge body:
//   under (the forge's own linen shirt and braies) -> body (gambeson) -> armour (mail, then plates) -> over
//   (surcoat / tabard in the Thornwick livery); head (coif or hood, then a helmet), hands, legs, feet.
// Each piece is its own skinned mesh made from the figure's own outfit or skin: the triangles of a body region
// (by each vertex's main bone and its height on the body), pushed out along the smoothed normal by the piece's
// layer offset, keeping the same bone weights. So every layer follows the body exactly in every animation, a
// higher layer always sits outside a lower one, and the triangles a solid piece covers (outfit or lower layers)
// are dropped instead of drawn. Hats' brims and a raised visor are small rigid parts on the head bone.
// Each piece has protection per damage type (cut, blunt, pierce), noise and stamina cost (Phase F reads them).
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Tracker } from './memory.ts'
import type { TierName } from './tiers.ts'
import { TextureSets, texTierFor, type SetName } from './textures.ts'
import { FABRICS } from './fabric.ts'
import { mailMaterial } from './mail.ts'
import { steelMaterial } from './plate.ts'

// ---- Tim: tune here ----
export type Slot = 'under' | 'body' | 'armour' | 'over' | 'head' | 'hands' | 'legs' | 'feet'
export type Area = 'torso' | 'arms' | 'legs' | 'head' | 'neck' | 'hands' | 'feet'
export type Dmg = 'cut' | 'blunt' | 'pierce'
type Look = { kind: 'cloth'; set: SetName; tint: number } | { kind: 'livery' } | { kind: 'mail' } | { kind: 'steel'; rust: string } | { kind: 'leather'; tint: number }
/** A body region: vertices whose main bone matches and whose height (share of the figure's height) is in range. */
/** A body region: main bone, height range (share of the figure's height), |x| from the middle at most wMax (share
 *  of height: straight armholes), and noFace = leave the face oval open. Edges are cut straight along these limits. */
interface Region { bones: RegExp; hMin?: number; hMax?: number; wMax?: number; noFace?: boolean }
export interface Piece {
  slot: Slot; layer: number; label: string
  /** outfit = the forge clothes; skin; body = both (bare skin where the clothes stop, pushed out by SKIN_UNDER more);
   *  helmet = a rigid shell fitted to the skull (no ears or hair copied into the steel). */
  base: 'outfit' | 'skin' | 'body' | 'helmet'; region: Region; offset: number // m out from the base surface
  look: Look; opaque: boolean
  /** skirts: only hide what is under them above this height (share of H), so a gap between the legs shows the layer
   *  beneath, not the void (cloth motion, Step 53, keeps the skirt whole) */
  hideMin?: number
  covers: Area[]
  protect: Record<Dmg, number> // share of a hit's damage stopped (0..1)
  noise: number; stamina: number
  helmet?: 'bascinet' | 'kettle'
}
/** hip line (share of H) below which skirt pieces hide nothing */
export const HIDE_SKIRT = 0.52
/** on cloth tiers the body of a surcoat runs this far (share of H) past the top of its free skirt, over the seam */
export const SKIRT_OVERLAP = 0.025
/** a kit mesh's culling sphere: its posed bounds × this, plus this (m), for the limbs' reach in any clip */
export const KIT_BOUNDS = [1.3, 0.25] as const
/** The Thornwick livery: per pale, woad blue (wearer's right) and bleached linen (left). */
export const LIVERY = { right: 0x2b4260, left: 0xddd6c6 }
const TORSO = /^(pelvis|spine_0[123]|clavicle_[lr])$/
const ARMS_UP = /^upperarm_[lr]$/, ARMS_LOW = /^lowerarm_[lr]$/
const HANDS = /^(hand_[lr]|(index|middle|ring|pinky|thumb)_0\d(_leaf)?_[lr])$/
const THIGH = /^thigh_[lr]$/, CALF = /^calf_[lr]$/, FOOT = /^(foot|ball|ball_leaf)_[lr]$/
const HEAD = /^(Head|neck_01)$/
const or = (...r: RegExp[]) => new RegExp(r.map((x) => x.source).join('|'))
export const PIECES: Record<string, Piece> = {
  gambeson: { slot: 'body', layer: 0, label: 'Gambeson', base: 'body', region: { bones: or(TORSO, ARMS_UP, ARMS_LOW, THIGH), hMin: 0.4, hMax: 0.845 }, offset: 0.008, look: { kind: 'cloth', set: 'fab_gambeson_d', tint: 0xc1b394 }, opaque: true, covers: ['torso', 'arms'], protect: { cut: 0.25, blunt: 0.3, pierce: 0.2 }, noise: 0.01, stamina: 0.05 },
  mail_shirt: { slot: 'armour', layer: 0, label: 'Mail shirt', base: 'body', region: { bones: or(TORSO, ARMS_UP, THIGH), hMin: 0.42, hMax: 0.835 }, offset: 0.014, look: { kind: 'mail' }, opaque: false, covers: ['torso', 'arms'], protect: { cut: 0.55, blunt: 0.15, pierce: 0.35 }, noise: 0.25, stamina: 0.12 },
  breastplate: { slot: 'armour', layer: 1, label: 'Breastplate and backplate', base: 'body', region: { bones: or(TORSO, ARMS_UP), hMin: 0.56, hMax: 0.81, wMax: 0.1 }, offset: 0.022, look: { kind: 'steel', rust: 'watch' }, opaque: true, covers: ['torso'], protect: { cut: 0.7, blunt: 0.4, pierce: 0.6 }, noise: 0.2, stamina: 0.1 },
  coat_of_plates: { slot: 'armour', layer: 1, label: 'Coat of plates', base: 'body', region: { bones: or(TORSO, ARMS_UP), hMin: 0.52, hMax: 0.815, wMax: 0.105 }, offset: 0.021, look: { kind: 'leather', tint: 0x2a211b }, opaque: true, covers: ['torso'], protect: { cut: 0.55, blunt: 0.35, pierce: 0.45 }, noise: 0.12, stamina: 0.08 },
  surcoat: { slot: 'over', layer: 0, hideMin: HIDE_SKIRT, label: 'Surcoat (livery)', base: 'body', region: { bones: or(TORSO, ARMS_UP, THIGH), hMin: 0.3, hMax: 0.82, wMax: 0.11 }, offset: 0.03, look: { kind: 'livery' }, opaque: true, covers: ['torso'], protect: { cut: 0.03, blunt: 0.02, pierce: 0.02 }, noise: 0.01, stamina: 0.01 },
  tabard: { slot: 'over', layer: 0, hideMin: HIDE_SKIRT, label: 'Tabard (livery)', base: 'body', region: { bones: or(TORSO, ARMS_UP, THIGH), hMin: 0.42, hMax: 0.82, wMax: 0.11 }, offset: 0.03, look: { kind: 'livery' }, opaque: true, covers: ['torso'], protect: { cut: 0.03, blunt: 0.02, pierce: 0.02 }, noise: 0.01, stamina: 0.01 },
  coif: { slot: 'head', layer: 0, label: 'Mail coif', base: 'skin', region: { bones: HEAD, hMin: 0.8, noFace: true }, offset: 0.007, look: { kind: 'mail' }, opaque: false, covers: ['head', 'neck'], protect: { cut: 0.4, blunt: 0.1, pierce: 0.3 }, noise: 0.05, stamina: 0.02 },
  hood: { slot: 'head', layer: 0, label: 'Wool hood', base: 'skin', region: { bones: HEAD, hMin: 0.8, noFace: true }, offset: 0.01, look: { kind: 'cloth', set: 'fab_wool', tint: 0x52402f }, opaque: true, covers: ['head', 'neck'], protect: { cut: 0.05, blunt: 0.05, pierce: 0.03 }, noise: 0, stamina: 0.01 },
  bascinet: { slot: 'head', layer: 1, label: 'Bascinet (visor up)', base: 'helmet', region: { bones: /^Head$/, hMin: 0.895, noFace: true }, offset: 0.022, look: { kind: 'steel', rust: 'watch' }, opaque: true, covers: ['head'], protect: { cut: 0.7, blunt: 0.45, pierce: 0.6 }, noise: 0.05, stamina: 0.05 , helmet: 'bascinet' },
  kettle_hat: { slot: 'head', layer: 1, label: 'Kettle hat', base: 'helmet', region: { bones: /^Head$/, hMin: 0.925 }, offset: 0.02, look: { kind: 'steel', rust: 'watch' }, opaque: true, covers: ['head'], protect: { cut: 0.6, blunt: 0.4, pierce: 0.5 }, noise: 0.03, stamina: 0.03 , helmet: 'kettle' },
  gloves: { slot: 'hands', layer: 0, label: 'Leather gloves', base: 'skin', region: { bones: HANDS }, offset: 0.0025, look: { kind: 'leather', tint: 0x6b4426 }, opaque: true, covers: ['hands'], protect: { cut: 0.1, blunt: 0.05, pierce: 0.05 }, noise: 0, stamina: 0 },
  gauntlets: { slot: 'hands', layer: 0, label: 'Gauntlets', base: 'skin', region: { bones: HANDS }, offset: 0.005, look: { kind: 'steel', rust: 'watch' }, opaque: true, covers: ['hands'], protect: { cut: 0.6, blunt: 0.35, pierce: 0.5 }, noise: 0.08, stamina: 0.03 },
  chausses: { slot: 'legs', layer: 0, label: 'Mail chausses', base: 'body', region: { bones: or(THIGH, CALF, FOOT), hMax: 0.47 }, offset: 0.012, look: { kind: 'mail' }, opaque: false, covers: ['legs', 'feet'], protect: { cut: 0.45, blunt: 0.1, pierce: 0.3 }, noise: 0.12, stamina: 0.06 },
  sabatons: { slot: 'feet', layer: 0, label: 'Sabatons', base: 'outfit', region: { bones: FOOT, hMax: 0.09 }, offset: 0.02, look: { kind: 'steel', rust: 'watch' }, opaque: true, covers: ['feet'], protect: { cut: 0.5, blunt: 0.3, pierce: 0.4 }, noise: 0.15, stamina: 0.04 },
}
export type PieceId = keyof typeof PIECES
/** Loadouts. The forge outfit is the linen under-layer in all of them. Everyone wears the livery. */
export const LOADOUTS: Record<string, PieceId[]> = {
  knight: ['gambeson', 'mail_shirt', 'breastplate', 'surcoat', 'coif', 'bascinet', 'gauntlets', 'chausses', 'sabatons'],
  watch_captain: ['gambeson', 'mail_shirt', 'coat_of_plates', 'surcoat', 'coif', 'bascinet', 'gloves', 'chausses'],
  watch_spear_bascinet: ['gambeson', 'mail_shirt', 'coat_of_plates', 'tabard', 'coif', 'bascinet', 'gloves'],
  watch_spear: ['gambeson', 'mail_shirt', 'coat_of_plates', 'tabard', 'kettle_hat', 'gloves'],
  watch_crossbow: ['gambeson', 'mail_shirt', 'tabard', 'kettle_hat', 'gloves'],
  watch_archer: ['gambeson', 'tabard', 'kettle_hat'],
}
/** Bare skin under a 'body' piece sits this much further in than the clothes (their thickness). */
export const SKIN_UNDER = 0.004
/** Helmets: how far below the crown the shell reaches (share of the skull height), a bascinet's point. */
export const HELMET = { brow: 0.945, bascinetAt: 0.915, kettleAt: 0.945, bascinetDown: 0.7, kettleDown: 0.5, point: 0.18, brim: 0.06, brimDrop: 0.025, visorLift: -1.15 }
/** The face hole of coifs, hoods and helmets: an oval on the front of the head; mid height and half height as shares
 *  of the figure's height, half width and how far forward it starts as shares of the head's radius. */
export const FACE = { mid: 0.9, halfH: 0.048, halfW: 0.68, front: 0.2 }
// -------------------------

/** The loadout a cast member wears (players: the Knight). */
export function loadoutFor(id: string): string | null {
  if (/^player_|stand_villager/.test(id)) return 'knight'
  if (id === 'watch_captain') return 'watch_captain'
  if (/^watch_spear_1/.test(id)) return 'watch_spear_bascinet'
  if (/^watch_spear/.test(id)) return 'watch_spear'
  if (/^watch_crossbow/.test(id)) return 'watch_crossbow'
  if (/^watch_archer/.test(id)) return 'watch_archer'
  return null
}

/** Slot rules: one piece per slot and layer; layers in a slot stack outward (bigger offset); a solid piece never sits
 *  inside a lower slot's piece on the same base. Returns the problems found (empty = fine). */
export function checkLoadout(ids: string[]): string[] {
  const out: string[] = []
  const seen = new Map<string, string>()
  for (const id of ids) {
    const p = PIECES[id]
    if (!p) { out.push(`unknown piece ${id}`); continue }
    const k = `${p.slot}/${p.layer}`
    if (seen.has(k)) out.push(`${id} and ${seen.get(k)} both take ${k}`)
    seen.set(k, id)
  }
  const order: Slot[] = ['under', 'body', 'armour', 'over']
  const torso = ids.map((i) => PIECES[i]).filter((p) => p && order.includes(p.slot))
  for (const a of torso) for (const b of torso) {
    const ra = order.indexOf(a.slot) * 10 + a.layer, rb = order.indexOf(b.slot) * 10 + b.layer
    if (ra < rb && a.base === b.base && a.offset >= b.offset) out.push(`${a.label} would show through ${b.label}`)
  }
  const head = ids.map((i) => PIECES[i]).filter((p) => p && p.slot === 'head')
  for (const a of head) for (const b of head) if (a.layer < b.layer && a.offset >= b.offset) out.push(`${a.label} would show through ${b.label}`)
  return out
}

/** Protection a loadout gives one area against one damage type: layers stack as 1 - product of (1 - p). */
export function protection(ids: string[], area: Area, dmg: Dmg): number {
  let pass = 1
  for (const id of ids) { const p = PIECES[id]; if (p && p.covers.includes(area)) pass *= 1 - p.protect[dmg] }
  return 1 - pass
}
/** Noise and stamina cost of a whole loadout (sums). */
export function burden(ids: string[]): { noise: number; stamina: number } {
  let noise = 0, stamina = 0
  for (const id of ids) { const p = PIECES[id]; if (p) { noise += p.noise; stamina += p.stamina } }
  return { noise, stamina }
}

// ---------------------------------------------------------------------------------------------------------------
// Building the meshes

interface BaseInfo {
  mesh: THREE.SkinnedMesh
  bindP: Float32Array // bind positions (m)
  h: Float32Array     // height share
  m: Float32Array     // region margin for the piece being built (scratch)
  bone: string[]
  weld: Float32Array  // welded smooth normal in geometry space
}

/** The figure's frame in bind space: floor, height, the head's centre (x, z) and radius. */
export interface Frame { lo: number; H: number; hx: number; hz: number; hr: number }

/** How far inside a region's limits a vertex is (>= 0 inside), in shares of the figure's height; null if its
 *  bone isn't one of the region's. Edges are cut where this crosses 0. */
export function regionMargin(r: Region, bone: string, x: number, y: number, z: number, f: Frame): number | null {
  if (!r.bones.test(bone)) return null
  const h = (y - f.lo) / f.H
  let m = Infinity
  if (r.hMin !== undefined) m = Math.min(m, h - r.hMin)
  if (r.hMax !== undefined) m = Math.min(m, r.hMax - h)
  if (r.wMax !== undefined) m = Math.min(m, r.wMax - Math.abs(x) / f.H)
  if (r.noFace) {
    const ov = ((x - f.hx) / (FACE.halfW * f.hr)) ** 2 + ((h - FACE.mid) / FACE.halfH) ** 2
    m = Math.min(m, Math.max((ov - 1) * 0.03, (f.hz + FACE.front * f.hr - z) / f.H))
  }
  return m
}

function baseInfo(mesh: THREE.SkinnedMesh, floor: number, height: number): BaseInfo {
  const g = mesh.geometry
  const P = g.getAttribute('position'), N = g.getAttribute('normal'), si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight')
  const n = P.count
  const bindP = new Float32Array(n * 3), h = new Float32Array(n), bone: string[] = new Array(n)
  const v = new THREE.Vector3()
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(mesh.bindMatrix)
    bindP[i * 3] = v.x; bindP[i * 3 + 1] = v.y; bindP[i * 3 + 2] = v.z
    h[i] = (v.y - floor) / height
    let bk = 0, bw = -1
    for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > bw) { bw = sw.getComponent(i, k); bk = si.getComponent(i, k) }
    bone[i] = mesh.skeleton.bones[bk]?.name ?? ''
  }
  // welded smooth normals (UV seams split vertices: offsetting by split normals would open cracks)
  const key = (i: number) => `${Math.round(P.getX(i) * 1e4)},${Math.round(P.getY(i) * 1e4)},${Math.round(P.getZ(i) * 1e4)}`
  const acc = new Map<string, THREE.Vector3>()
  for (let i = 0; i < n; i++) { const k = key(i); const a = acc.get(k) ?? new THREE.Vector3(); a.add(v.fromBufferAttribute(N, i)); acc.set(k, a) }
  const weld = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { const a = acc.get(key(i))!.clone().normalize(); weld[i * 3] = a.x; weld[i * 3 + 1] = a.y; weld[i * 3 + 2] = a.z }
  return { mesh, bindP, h, m: new Float32Array(n), bone, weld }
}

/** Triangles (by first index position) of a base whose three vertices are all in the mask. */
function trisIn(index: ArrayLike<number>, mask: Uint8Array): number[] {
  const out: number[] = []
  for (let t = 0; t < index.length; t += 3) if (mask[index[t]] && mask[index[t + 1]] && mask[index[t + 2]]) out.push(t)
  return out
}

export interface KitPart { id: string; mesh: THREE.Object3D; base?: THREE.SkinnedMesh; src?: Uint32Array; offset: number }
/** The body's measure for things hung on it later (Step 53 cloth): floor and height in bind space, the skeleton, and the
 *  bind-space box of the body's vertices in a height band (shares of H), only on bones matching `bones`. */
export interface KitFit {
  lo: number; H: number; skeleton: THREE.Skeleton
  band(h0: number, h1: number, bones: RegExp): { x0: number; x1: number; z0: number; z1: number; n: number }
}
export interface KitResult {
  loadout: string[]; parts: KitPart[]; hidden: number; added: number; unit?: number; debug?: string; drawn: THREE.Object3D[]
  fit?: KitFit
  /** with `clothSkirt`: the surcoat / tabard stops at the hip and its skirt (top and bottom, shares of H) is left to the cloth */
  skirt?: { id: string; top: number; bottom: number }
}

/** Shared look materials per figure call. */
async function lookMaterial(t: Tracker, sets: TextureSets, tier: TierName, look: Look, cache: Map<string, THREE.Material>): Promise<THREE.Material> {
  const k = JSON.stringify(look)
  const hit = cache.get(k)
  if (hit) return hit
  let m: THREE.Material
  if (look.kind === 'mail') m = await mailMaterial(t, sets, tier, 'bind')
  else if (look.kind === 'steel') m = await steelMaterial(t, sets, tier, look.rust, 'bind')
  else if (look.kind === 'leather') m = await projectedMaterial(t, sets, tier, 'fab_leather', look.tint, 0.4)
  else if (look.kind === 'livery') m = await projectedMaterial(t, sets, tier, 'fab_wool', 0xffffff, FABRICS.wool_broadcloth.tile, [LIVERY.right, LIVERY.left])
  else m = await projectedMaterial(t, sets, tier, look.set, look.tint, 0.27)
  cache.set(k, m)
  return m
}

/** A cloth / leather set projected on the bind pose at real scale (kit pieces have no UVs of their own worth using).
 *  `pale` = [right, left] colours split down the body's middle (the livery). */
export async function projectedMaterial(t: Tracker, sets: TextureSets, tier: TierName, set: SetName, tint: number, tile: number, pale?: [number, number]): Promise<THREE.MeshStandardMaterial> {
  const m = await sets.load(set, texTierFor(tier))
  const mat = t.track(new THREE.MeshStandardMaterial({
    name: 'kit_' + set, color: new THREE.Color(pale ? 0xffffff : tint).multiplyScalar(pale ? 1 : 2), map: m.col, normalMap: m.nrm,
    roughnessMap: m.orm, aoMap: m.orm, roughness: 1, metalness: 0, side: THREE.DoubleSide,
  }))
  const uni = { bfKTile: { value: 1 / tile }, bfKPaleR: { value: new THREE.Color(pale?.[0] ?? 0xffffff).multiplyScalar(2) }, bfKPaleL: { value: new THREE.Color(pale?.[1] ?? 0xffffff).multiplyScalar(2) } }
  if (pale) mat.defines = { ...mat.defines, BF_KIT_PALE: '' }
  const sub = (chunk: string) => THREE.ShaderChunk[chunk as keyof typeof THREE.ShaderChunk].replace(/v(Map|NormalMap|RoughnessMap|AoMap)Uv/g, 'bfKUv')
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uni)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBfKP;\nvarying vec3 vBfKN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBfKP = position;\nvBfKN = normal;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBfKP;\nvarying vec3 vBfKN;\nuniform float bfKTile;\nuniform vec3 bfKPaleR;\nuniform vec3 bfKPaleL;\nvec2 bfKUv;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  { vec3 a = abs( normalize( vBfKN ) ); bfKUv = ( a.x > a.y && a.x > a.z ? vBfKP.zy : ( a.z > a.y ? vBfKP.xy : vBfKP.xz ) ) * bfKTile; }`)
      .replace('#include <map_fragment>', sub('map_fragment') + `
#ifdef BF_KIT_PALE
  diffuseColor.rgb *= vBfKP.x < 0.0 ? bfKPaleR : bfKPaleL;
#endif`)
      .replace('#include <normal_fragment_begin>', sub('normal_fragment_begin'))
      .replace('#include <normal_fragment_maps>', sub('normal_fragment_maps'))
      .replace('#include <roughnessmap_fragment>', sub('roughnessmap_fragment'))
      .replace('#include <aomap_fragment>', sub('aomap_fragment'))
  }
  mat.customProgramCacheKey = () => '|bfkitproj' + (pale ? 'p' : '')
  return mat
}

/** Hide the head hair (cards and the forge's hair) under a head piece; call again if hair is added after the kit. */
export function hideHeadHair(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh && !Array.isArray(m.material) && /^(bf_headhair|bf_headcloth|fire_hair)$/.test((m.material as THREE.Material).name)) m.visible = false
  })
}
/** True when a loadout covers the head. */
export function coversHead(ids: string[]): boolean { return ids.some((i) => PIECES[i]?.slot === 'head') }

/** Dress a figure (its forge outfit and skin meshes, high detail). Returns the parts (for checks). */
export async function applyKit(root: THREE.Object3D, loadoutName: string | string[], tier: TierName, t: Tracker, sets: TextureSets, opts: { clothSkirt?: boolean } = {}): Promise<KitResult> {
  const ids = (typeof loadoutName === 'string' ? LOADOUTS[loadoutName] ?? [] : loadoutName).filter((i) => PIECES[i])
  const result: KitResult = { loadout: ids, parts: [], hidden: 0, added: 0, drawn: [] }
  if (!ids.length) return result
  root.updateMatrixWorld(true)
  const bases: Record<'outfit' | 'skin', BaseInfo[]> = { outfit: [], skin: [] }
  const found: [THREE.SkinnedMesh, 'outfit' | 'skin'][] = []
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh || /_lod|_far/.test(m.name) || Array.isArray(m.material) || m.name.startsWith('kit_')) return
    const name = (m.material as THREE.Material).name
    if (/^mh_outfit/.test(name)) found.push([m, 'outfit'])
    else if (/^mh_skin/.test(name)) found.push([m, 'skin']) // body, and on the hero set its own face and hands
  })
  // the figure's height in bind space, from the skin (feet to crown)
  let lo = Infinity, hi = -Infinity
  const w = new THREE.Vector3()
  for (const [m] of found) { const P = m.geometry.getAttribute('position'); for (let i = 0; i < P.count; i++) { w.fromBufferAttribute(P, i).applyMatrix4(m.bindMatrix); lo = Math.min(lo, w.y); hi = Math.max(hi, w.y) } }
  const height = hi - lo
  // metres per bind-space unit: the model is scaled to the figure's height after it was bound
  const sk0 = found[0]?.[0].skeleton
  const unit = sk0 ? new THREE.Vector3().setFromMatrixScale(sk0.bones[0].matrixWorld).x * new THREE.Vector3().setFromMatrixScale(sk0.boneInverses[0]).x / (new THREE.Vector3().setFromMatrixScale(root.matrixWorld).x || 1) : 1
  result.unit = unit
  for (const [m, k] of found) bases[k].push(baseInfo(m, lo, height))
  // the head: the skull's box above the brow (no nose or ears in it): centre and radius
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (const b of bases.skin) for (let i = 0; i < b.h.length; i++) if (b.bone[i] === 'Head' && b.h[i] > HELMET.brow) {
    x0 = Math.min(x0, b.bindP[i * 3]); x1 = Math.max(x1, b.bindP[i * 3]); z0 = Math.min(z0, b.bindP[i * 3 + 2]); z1 = Math.max(z1, b.bindP[i * 3 + 2])
  }
  const ok = x1 > x0
  const hx = ok ? (x0 + x1) / 2 : 0, hz = ok ? (z0 + z1) / 2 : 0, hr = ok ? Math.max(x1 - x0, z1 - z0) / 2 : 0
  const skull = { rx: ok ? (x1 - x0) / 2 : 0, rz: ok ? (z1 - z0) / 2 : 0 }
  const frame: Frame = { lo, H: height, hx, hz, hr: hr || 0.09 }
  if (sk0) result.fit = {
    lo, H: height, skeleton: sk0,
    band(h0, h1, bones) {
      const o = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, n: 0 }
      for (const b of [...bases.outfit, ...bases.skin]) for (let i = 0; i < b.h.length; i++) {
        if (b.h[i] < h0 || b.h[i] > h1 || !bones.test(b.bone[i])) continue
        const x = b.bindP[i * 3], z = b.bindP[i * 3 + 2]
        o.x0 = Math.min(o.x0, x); o.x1 = Math.max(o.x1, x); o.z0 = Math.min(o.z0, z); o.z1 = Math.max(o.z1, z); o.n++
      }
      return o
    },
  }
  const cache = new Map<string, THREE.Material>()
  // masks per piece per base
  type Job = { id: string; p: Piece; b: BaseInfo; mask: Uint8Array; hide: Uint8Array; margin: Float32Array; bone: Uint8Array }
  const jobs: Job[] = []
  for (const id of ids) {
    let p = PIECES[id]
    // Step 53: on cloth tiers the skirt of a surcoat / tabard hangs free: the piece stops at the hip
    if (opts.clothSkirt && p.hideMin !== undefined && (p.region.hMin ?? 0) < p.hideMin) {
      result.skirt = { id, top: p.hideMin, bottom: p.region.hMin ?? 0 }
      p = { ...p, region: { ...p.region, hMin: p.hideMin - SKIRT_OVERLAP } }
    }
    const list = p.base === 'helmet' ? [] : p.base === 'body' ? [...bases.outfit, ...bases.skin] : bases[p.base]
    for (const b of list) {
      const n = b.h.length, mask = new Uint8Array(n), margin = new Float32Array(n), bone = new Uint8Array(n)
      let any = 0
      for (let i = 0; i < n; i++) {
        const mg = regionMargin(p.region, b.bone[i], b.bindP[i * 3], b.bindP[i * 3 + 1], b.bindP[i * 3 + 2], frame)
        if (mg === null) continue
        bone[i] = 1; margin[i] = mg
        if (mg >= 0) { mask[i] = 1; any++ }
      }
      const hide = p.hideMin === undefined ? mask : mask.map((m, i) => (m && b.h[i] >= p.hideMin! ? 1 : 0))
      if (any) jobs.push({ id, p, b, mask, hide, margin, bone })
    }
  }
  // build each piece, minus triangles a solid piece further out covers
  const v = new THREE.Vector3(), inv = new THREE.Matrix4()
  for (const j of jobs) {
    const g0 = j.b.mesh.geometry
    const index = g0.getIndex()!.array
    let tris = trisIn(index, j.mask)
    const above = jobs.filter((o) => o.b === j.b && o.p.opaque && o.p.offset > j.p.offset)
    if (above.length) tris = tris.filter((tt) => !above.some((o) => o.hide[index[tt]] && o.hide[index[tt + 1]] && o.hide[index[tt + 2]]))
    if (!tris.length) continue
    // hems: triangles crossing a height limit (bone and face tests passed) are cut at the limit, so the edge is a
    // straight line round the body instead of a stair of whole triangles
    const edges: number[] = []
    for (let tt = 0; tt < index.length; tt += 3) {
      const a = index[tt], b = index[tt + 1], c = index[tt + 2]
      const n = j.mask[a] + j.mask[b] + j.mask[c]
      if (n > 0 && n < 3 && j.bone[a] && j.bone[b] && j.bone[c]) edges.push(tt)
    }
    // vertices: [a, b, t] = the point t of the way from base vertex a to b (a plain vertex: [a, a, 0])
    const verts: [number, number, number][] = []
    const remap = new Map<number, number>()
    const idx: number[] = []
    const plain = (vi: number) => { let q = remap.get(vi); if (q === undefined) { q = verts.length; remap.set(vi, q); verts.push([vi, vi, 0]) } return q }
    for (const tt of tris) for (let k = 0; k < 3; k++) idx.push(plain(index[tt + k]))
    // clip each crossing triangle against margin >= 0 (Sutherland-Hodgman, keeps the winding), then fan it
    const cut = (u: number, w: number) => {
      const mu = j.margin[u], mw = j.margin[w]
      const tc = Math.min(1, Math.max(0, mu / ((mu - mw) || 1e-6)))
      verts.push([u, w, tc]); return verts.length - 1
    }
    for (const tt of edges) {
      const tri = [index[tt], index[tt + 1], index[tt + 2]]
      const poly: number[] = []
      for (let k = 0; k < 3; k++) {
        const u = tri[k], w = tri[(k + 1) % 3]
        const iu = j.margin[u] >= 0, iw = j.margin[w] >= 0
        if (iu) poly.push(plain(u))
        if (iu !== iw) poly.push(cut(u, w))
      }
      for (let k = 1; k + 1 < poly.length; k++) idx.push(poly[0], poly[k], poly[k + 1])
    }
    const src = verts.map(([a, b, tc]) => (tc < 0.5 ? a : b))
    const g = new THREE.BufferGeometry()
    const P0 = g0.getAttribute('position'), N0 = g0.getAttribute('normal'), SI = g0.getAttribute('skinIndex'), SW = g0.getAttribute('skinWeight')
    const pos = new Float32Array(src.length * 3), nor = new Float32Array(src.length * 3)
    const si = new (SI.array.constructor as Uint16ArrayConstructor)(src.length * 4), sw = new Float32Array(src.length * 4)
    // offset in geometry space: the bind matrix may scale, so convert the metre offset back
    inv.copy(j.b.mesh.bindMatrixInverse)
    const scale = new THREE.Vector3().setFromMatrixScale(j.b.mesh.bindMatrix).x || 1
    const pa = new THREE.Vector3(), pb = new THREE.Vector3()
    const off = j.p.offset + (j.p.base === 'body' && bases.skin.includes(j.b) ? SKIN_UNDER : 0)
    const at = (vi: number, out: THREE.Vector3) => {
      v.set(j.b.weld[vi * 3], j.b.weld[vi * 3 + 1], j.b.weld[vi * 3 + 2]).multiplyScalar(off / unit / scale)
      return out.fromBufferAttribute(P0, vi).add(v)
    }
    for (let i = 0; i < verts.length; i++) {
      const [a, b, tc] = verts[i], s = src[i]
      at(a, pa); if (b !== a) pa.lerp(at(b, pb), tc)
      pos[i * 3] = pa.x; pos[i * 3 + 1] = pa.y; pos[i * 3 + 2] = pa.z
      nor[i * 3] = N0.getX(s); nor[i * 3 + 1] = N0.getY(s); nor[i * 3 + 2] = N0.getZ(s)
      for (let k = 0; k < 4; k++) { si[i * 4 + k] = SI.getComponent(s, k); sw[i * 4 + k] = SW.getComponent(s, k) }
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(src.length * 2), 2))
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4))
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4))
    g.setIndex(idx)
    g.computeBoundingSphere()
    const mat = await lookMaterial(t, sets, tier, j.p.look, cache)
    const mesh = new THREE.SkinnedMesh(g, mat)
    mesh.name = 'kit_' + j.id
    mesh.castShadow = j.b.mesh.castShadow; mesh.receiveShadow = true
    mesh.bind(j.b.mesh.skeleton, j.b.mesh.bindMatrix)
    result.parts.push({ id: j.id, mesh, base: j.b.mesh, src: Uint32Array.from(src), offset: off })
    result.added += idx.length / 3
  }
  // one draw per material: skinned pieces sharing a material and a skeleton are merged (the knight's mail shirt,
  // coif and chausses are one mesh); the per-piece meshes stay out of the scene for the clearance check
  const groups = new Map<string, KitPart[]>()
  for (const part of result.parts) {
    const m = part.mesh as THREE.SkinnedMesh
    const key = (m.material as THREE.Material).uuid + '|' + m.skeleton.uuid + '|' + m.bindMatrix.elements.map((e) => e.toFixed(5)).join(',')
    groups.set(key, [...(groups.get(key) ?? []), part])
  }
  for (const parts of groups.values()) {
    const first = parts[0].mesh as THREE.SkinnedMesh
    const geo = parts.length > 1 ? mergeGeometries(parts.map((q) => (q.mesh as THREE.SkinnedMesh).geometry)) : first.geometry
    if (!geo) continue
    const mesh = parts.length > 1 ? new THREE.SkinnedMesh(geo, first.material) : first
    mesh.name = 'kit_' + parts.map((q) => q.id).join('+')
    mesh.castShadow = first.castShadow; mesh.receiveShadow = true
    parts[0].base!.parent!.add(mesh)
    mesh.bind(first.skeleton, first.bindMatrix)
    // culled like the body (not drawn into every shadow view): the posed bounds, padded for the limbs' reach
    mesh.computeBoundingSphere()
    mesh.boundingSphere!.radius = mesh.boundingSphere!.radius * KIT_BOUNDS[0] + KIT_BOUNDS[1] / unit
    t.track(geo)
    result.drawn.push(mesh)
  }
  // the base's own triangles under a solid piece are not drawn (a new index on the same attributes)
  for (const kind of ['outfit', 'skin'] as const) for (const b of bases[kind]) {
    const solid = jobs.filter((j) => j.b === b && j.p.opaque)
    if (!solid.length) continue
    const g0 = b.mesh.geometry, index = g0.getIndex()!.array
    const keep: number[] = []
    for (let tt = 0; tt < index.length; tt += 3) {
      const covered = solid.some((j) => j.hide[index[tt]] && j.hide[index[tt + 1]] && j.hide[index[tt + 2]])
      if (covered) result.hidden++
      else keep.push(index[tt], index[tt + 1], index[tt + 2])
    }
    const g = new THREE.BufferGeometry()
    for (const [name, a] of Object.entries(g0.attributes)) g.setAttribute(name, a)
    g.setIndex(keep)
    g.boundingSphere = g0.boundingSphere; g.boundingBox = g0.boundingBox
    b.mesh.geometry = g
    t.track(g)
  }
  // head pieces hide the head hair (cards and forge hair) under them
  if (ids.some((i) => PIECES[i].slot === 'head')) hideHeadHair(root)
  // helmets: rigid shells on the head bone, fitted to the skull (an ellipsoid through the skin above the ears)
  const head = bases.skin.length ? bases.skin[0].mesh.skeleton.bones.find((x) => x.name === 'Head') : undefined
  for (const id of ids) {
    const p = PIECES[id]
    if (p.base !== 'helmet' || !head || !p.helmet) continue
    let top = -Infinity
    const cy = frame.lo + (p.helmet === 'kettle' ? HELMET.kettleAt : HELMET.bascinetAt) * frame.H
    for (const b of bases.skin) for (let i = 0; i < b.h.length; i++) if (b.bone[i] === 'Head') top = Math.max(top, b.bindP[i * 3 + 1])
    const rx = skull.rx, rz = skull.rz
    if (!rx) continue
    const ry = top - cy
    result.debug = `unit ${unit.toFixed(3)} H ${frame.H.toFixed(3)} r ${rx.toFixed(3)},${ry.toFixed(3)},${rz.toFixed(3)} hr ${frame.hr.toFixed(3)}`
    const o = p.offset / unit
    const geos = helmetGeometry(p.helmet, rx + o, ry + o, rz + o, 1 / unit)
    const sk = bases.skin.find((b) => b.mesh.skeleton.bones.includes(head))!.mesh.skeleton
    const bi = sk.boneInverses[sk.bones.indexOf(head)]
    const mat = await lookMaterial(t, sets, tier, p.look, cache)
    for (const [k, geo] of geos.entries()) {
      geo.setAttribute('bfPiece', new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 2), 2))
      const mesh = new THREE.Mesh(geo, mat)
      mesh.name = `kit_${id}_${k}`
      // bind space == world at bind time: local to the head = boneInverse x world
      const local = new THREE.Matrix4().multiplyMatrices(bi, new THREE.Matrix4().makeTranslation(frame.hx, cy, frame.hz))
      local.decompose(mesh.position, mesh.quaternion, mesh.scale)
      mesh.castShadow = true
      head.add(mesh)
      t.track(geo)
      result.parts.push({ id, mesh, offset: p.offset })
      result.drawn.push(mesh)
      result.added += (geo.getIndex()?.count ?? 0) / 3
    }
  }
  return result
}

/** Clipping check in the current pose: for every kit vertex, how far it sits outside the base vertex it came from,
 *  along the base's skinned normal, as a share of its offset (1 = exactly the offset, < 0 = inside the body). */
export function kitClearance(kit: KitResult): { worst: number; under: number; total: number } {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3()
  let worst = Infinity, under = 0, total = 0
  for (const part of kit.parts) {
    if (!part.base || !part.src) continue
    const km = part.mesh as THREE.SkinnedMesh, bm = part.base
    const KP = km.geometry.getAttribute('position'), BP = bm.geometry.getAttribute('position'), BN = bm.geometry.getAttribute('normal')
    const step = Math.max(1, Math.floor(part.src.length / 2000))
    for (let i = 0; i < part.src.length; i += step) {
      const s = part.src[i]
      a.fromBufferAttribute(KP, i); km.applyBoneTransform(i, a)
      b.fromBufferAttribute(BP, s); bm.applyBoneTransform(s, b)
      c.fromBufferAttribute(BP, s).addScaledVector(n.fromBufferAttribute(BN, s), 0.01); bm.applyBoneTransform(s, c)
      n.subVectors(c, b).normalize()
      const scale = new THREE.Vector3().setFromMatrixScale(bm.bindMatrix).x || 1
      const d = a.sub(b).dot(n) * scale * (kit.unit ?? 1) / part.offset
      worst = Math.min(worst, d); total++
      if (d < 0.25) under++
    }
  }
  return { worst: total ? worst : 1, under, total }
}

/** A helmet's shell(s) round the origin (the skull's centre at ear-top height), +z forward:
 *  bascinet = a dome down past the ears to the nape with the face open and a slight point at the back of the crown,
 *  plus its visor turned up over the brow; kettle = a cap with a sloping brim. */
export function helmetGeometry(kind: 'bascinet' | 'kettle', rx: number, ry: number, rz: number, m = 1): THREE.BufferGeometry[] {
  const H = HELMET
  const shell = (thetaMax: number, phiStart = 0, phiLen = Math.PI * 2, thetaStart = 0) => {
    const g = new THREE.SphereGeometry(1, 64, 32, phiStart, phiLen, thetaStart, thetaMax - thetaStart)
    const P = g.getAttribute('position')
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i)
      const pt = kind === 'bascinet' ? H.point * Math.pow(Math.max(0, y), 4) : 0
      P.setXYZ(i, x * rx, (y + pt) * ry, (z - pt * 0.6) * rz)
    }
    return g
  }
  const out: THREE.BufferGeometry[] = []
  if (kind === 'kettle') {
    out.push(shell(Math.PI * H.kettleDown))
    const brim = new THREE.CylinderGeometry(1, 1, 1, 32, 1, true)
    const P = brim.getAttribute('position')
    for (let i = 0; i < P.count; i++) {
      const up = P.getY(i) > 0
      const a = Math.atan2(P.getZ(i), P.getX(i))
      const k = up ? 0.99 : 1 + H.brim * m / Math.min(rx, rz)
      P.setXYZ(i, Math.cos(a) * rx * k, up ? 0.003 * m : -H.brimDrop * m, Math.sin(a) * rz * k)
    }
    brim.computeVertexNormals()
    out.push(brim)
  } else {
    const g = shell(Math.PI * H.bascinetDown)
    // open the face: drop triangles in front below the brow
    const P = g.getAttribute('position'), I = g.getIndex()!.array, keep: number[] = []
    for (let k = 0; k < I.length; k += 3) {
      let y = 0, z = 0
      for (let q = 0; q < 3; q++) { y += P.getY(I[k + q]) / ry / 3; z += P.getZ(I[k + q]) / rz / 3 }
      if (!(z > 0.3 && y < 0.42)) keep.push(I[k], I[k + 1], I[k + 2])
    }
    g.setIndex(keep)
    g.computeVertexNormals()
    out.push(g)
    // the visor: the face part of a slightly bigger shell, turned up on its side pivots
    const v = new THREE.SphereGeometry(1, 24, 8, Math.PI / 2 - 0.85, 1.7, Math.PI * 0.36, Math.PI * 0.26)
    const VP = v.getAttribute('position')
    for (let i = 0; i < VP.count; i++) VP.setXYZ(i, VP.getX(i) * (rx + 0.01 * m), VP.getY(i) * (ry + 0.01 * m), VP.getZ(i) * (rz + 0.012 * m))
    v.rotateX(H.visorLift)
    v.computeVertexNormals()
    out.push(v)
  }
  for (const g of out) g.computeBoundingSphere()
  return out
}
