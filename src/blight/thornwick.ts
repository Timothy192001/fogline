// Realism Stage 2: the real Thornwick blockout, replacing the Step 10 placeholder square (?village=shell keeps it).
// Built in code from the fixed layout (reference/blight/THORNWICK_LAYOUT.md) and dressed with CC0 Poly Haven photo
// sets (mud, cobbles, plaster, timber, thatch, stone, planks, bark, snow: tools/blight/texture-sources.json).
//
// - Ground: gently rolling height field, flat inside the palisade, a ditch outside it, a marsh basin and the
//   plague pit. groundAt() is the same function the player, the dead and every prop stand on.
// - Buildings: timber-frame houses (wattle-and-daub plaster, oak frame, thatch), the church, the Old Keep, the smithy,
//   the gatehouse and the palisade. Every piece carries metre-scale UVs and vertex colours: dirt and damp at the foot
//   of walls, soot under the eaves, a different weathering tint per building (so nothing looks cloned).
// - Draw calls: static pieces are merged per region and material (one mesh each, still frustum-culled per region);
//   repeated things are instanced (palisade logs, stakes, trees, firs, hedges, grass, reeds, grave markers), one
//   draw call per kind. Grass, reeds and trees sway in the wind in the vertex shader.
// - Collision stays simple: one box per building / wall run (engine/collide.ts).
import * as THREE from 'three'
import { applySurface, SURFACE_TIERS, type SurfaceOpts } from './surface.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Walkable, Box } from '../engine/collide.ts'
import type { Tracker } from './memory.ts'
import { FireLights } from './fire.ts'
import { WET } from './wet.ts'
import type { FireKind } from './light.ts'
import type { TexSlot } from './textures.ts'
import { paintTexture, type Torch, type Village } from './village.ts'
import { cutout, type AaMode } from './post.ts'
import { placeScans, scanPose } from '../engine/scanprops.ts'
import { placeField, fieldPose, scatter as scatterField, type FieldProp } from '../engine/fieldkit.ts'

/** Sizes and counts. Counts are scaled per tier (`dressing`). */
export const THORN = {
  palisade: { x: 70, z: 60, gateHalf: 3, logR: [0.16, 0.21] as [number, number], logH: [3.7, 4.1] as [number, number] },
  ditch: { from: 2.5, to: 8, depth: 1.1 },
  /** Hills past the fields: start `from` m outside the palisade, full by `full`; height (m) of the broad swells and the
   *  smaller knolls on them; `sea` the share of the noise left as low ground; kept off the marsh water (from, to m). */
  hills: { from: 22, full: 75, scale: 0.0085, height: 18, sea: 0.36, knoll: 3, marsh: [34, 58] as [number, number] },
  wallWalk: { y: 3.0, x: 30 },
  square: { r: 13 },
  /** Terrain: size (m) and grid cells along a side per tier. */
  terrain: { size: 330, cells: { low: 90, medium: 110, high: 180, ultra: 200 } as Record<string, number> },
  /** Dressing multipliers per tier (grass, reeds, trees). */
  dressing: { low: 0.35, medium: 0.6, high: 1, ultra: 1.25 } as Record<string, number>,
  grass: 5200, reeds: 1600, trees: 120, firs: 90, hedges: 230,
  /** Texture tiling: metres per repeat. */
  tile: { mud: 3, cobble: 2.2, plaster: 1.6, timber: 1.2, thatch: 1.5, stone: 2.4, wood: 1.6, bark: 1.4, snow: 3 },
  wind: { amp: 0.06, speed: 1 },
  /** Photo-scanned dressing out in the fields and hills (per tier `dressing`): rock clusters (per set), stumps,
   *  fallen trunks, dead branches. */
  scans: { rocks: 9, stumps: 22, trunks: 14, branches: 6 },
  /** Fogline's map pass kit (engine/fieldkit.ts): blight-shattered tall trees and broken fences out in the fields, ruined
   *  farmsteads up on the hills (x, z, yaw, which), by tier. Night tint on the baked photo colour. */
  field: {
    snags: { low: 8, medium: 16, high: 26, ultra: 32 } as Record<string, number>,
    fences: { low: 4, medium: 10, high: 14, ultra: 16 } as Record<string, number>,
    ruins: [[-118, -96, 0.6, 0], [-128, 18, 1.4, 1], [122, 24, -0.8, 1], [18, -138, 0.2, 1], [-62, -132, -0.4, 0]] as [number, number, number, number][],
    tint: 0x948a80,
  },
}

/** Wind time shared by every swaying material. */
const WIND = { uWindT: { value: 0 }, uWindAmp: { value: THORN.wind.amp } }

// ---------------- ground ----------------

const hash = (x: number, z: number) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s) }
function vnoise(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz)
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1)
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz
}
const fbm = (x: number, z: number) => vnoise(x, z) * 0.55 + vnoise(x * 2.1 + 5.2, z * 2.1 + 1.3) * 0.3 + vnoise(x * 4.3 + 9.1, z * 4.3 + 7.7) * 0.15
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** Signed distance outside the palisade rectangle (negative inside). */
function outside(x: number, z: number): number {
  const P = THORN.palisade
  const dx = Math.abs(x) - P.x, dz = Math.abs(z) - P.z
  return dx > 0 || dz > 0 ? Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) : Math.max(dx, dz)
}

/** Ground height (m) anywhere in Thornwick. Pure, cheap: the player and the dead call it every frame. */
export function groundAt(x: number, z: number): number {
  const out = outside(x, z)
  // inside: nearly flat (the square and the houses stand level); outside: rolling fields
  const roll = (fbm(x * 0.016 + 3.1, z * 0.016 + 7.3) - 0.5) * 3.2 + (fbm(x * 0.05, z * 0.05) - 0.5) * 0.5
  let h = roll * smooth(0, 26, out) + (fbm(x * 0.09, z * 0.09) - 0.5) * 0.16 * (1 - smooth(-30, -8, -out) * 0.5)
  // the ditch round the palisade (a causeway at the north gate)
  const D = THORN.ditch
  if (out > D.from - 2 && out < D.to + 2) {
    const k = smooth(D.from - 2, D.from + 0.8, out) * (1 - smooth(D.to - 0.8, D.to + 2, out))
    const causeway = z < 0 && Math.abs(x) < 5 ? 1 - smooth(3.5, 5, Math.abs(x)) : 0
    h -= D.depth * k * (1 - causeway)
  }
  // the marsh basin and the plague pit
  const dm = Math.hypot(x - 70, z + 115)
  // more uneven: the fields roll up into real hills further out (none by the gate, the dead's ground or the marsh's water)
  const H = THORN.hills
  h += smooth(H.from, H.full, out) * smooth(H.marsh[0], H.marsh[1], dm) * ((fbm(x * H.scale + 1.7, z * H.scale + 4.2) - H.sea) * H.height + (fbm(x * 0.031 + 8.3, z * 0.031 + 2.9) - 0.5) * H.knoll)
  h -= 1.1 * (1 - smooth(14, 32, dm))
  const dp = Math.hypot(x + 50, z + 95)
  h -= 1.4 * (1 - smooth(2.5, 5.5, dp))
  return h
}

// ---------------- geometry helpers ----------------

type Rgb = [number, number, number]
const tmpN = new THREE.Vector3()

/** UVs in metres, projected from each vertex's own face direction (box-mapping), in the geometry's current frame. */
function metreUV(g: THREE.BufferGeometry, tile = 1): THREE.BufferGeometry {
  const p = g.getAttribute('position'), n = g.getAttribute('normal')
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    tmpN.set(Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i)))
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    let u: number, v: number
    if (tmpN.y >= tmpN.x && tmpN.y >= tmpN.z) { u = x; v = z } else if (tmpN.x >= tmpN.z) { u = z; v = y } else { u = x; v = y }
    uv[i * 2] = u / tile; uv[i * 2 + 1] = v / tile
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}

/** Vertex colours from a function of the vertex's position (in the geometry's current frame). */
function shade(g: THREE.BufferGeometry, f: ((x: number, y: number, z: number) => Rgb | number) | Rgb | number): THREE.BufferGeometry {
  const fn = typeof f === 'function' ? f : () => f
  const p = g.getAttribute('position')
  const c = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const v = fn(p.getX(i), p.getY(i), p.getZ(i))
    const [r, gg, b] = typeof v === 'number' ? [v, v, v] : v
    c[i * 3] = r; c[i * 3 + 1] = gg; c[i * 3 + 2] = b
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3))
  return g
}

const plain = (g: THREE.BufferGeometry, k: Rgb | number = 1) => shade(g, () => k)
const mul = (a: Rgb, k: number): Rgb => [a[0] * k, a[1] * k, a[2] * k]

/** A box with metre UVs, `segH` rows up its height (for vertex-colour grime) and its base at y = 0. */
function box(w: number, h: number, d: number, tile: number, segH = 1): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d, 1, segH, 1)
  g.translate(0, h / 2, 0)
  return metreUV(g, tile)
}

/** Grime: darker and a little browner near the foot of a wall (damp, mud splash), soot near `top`. */
function grime(tint: Rgb, foot = 1.0, top = 99, soot = 0.75) {
  return (_x: number, y: number): Rgb => {
    const f = 0.5 + 0.5 * smooth(0, foot, y)
    const s = 1 - (1 - soot) * smooth(top - 1.2, top, y)
    const k = f * s
    return [tint[0] * k * (y < foot ? 0.96 : 1), tint[1] * k * (y < foot ? 0.93 : 1), tint[2] * k * (y < foot ? 0.88 : 1)]
  }
}

/** Collects geometry per material and merges it into one mesh per material (one draw call each). */
class Kit {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>()
  tris = 0
  add(mat: THREE.Material, g: THREE.BufferGeometry, m?: THREE.Matrix4): void {
    let x = g.index ? g.toNonIndexed() : g
    if (x !== g) g.dispose()
    if (!x.getAttribute('color')) plain(x)
    if (!x.getAttribute('uv')) metreUV(x)
    for (const k of Object.keys(x.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) x.deleteAttribute(k)
    x.morphAttributes = {}
    if (m) x = x.applyMatrix4(m)
    const list = this.parts.get(mat) ?? []
    list.push(x)
    this.parts.set(mat, list)
  }
  /** Materials that cast no shadow (Realism Stage 3, High: small details whose moon shadows barely show). */
  static lean = new Set<string>()
  build(group: THREE.Group, name: string, shadows = true): void {
    for (const [mat, list] of this.parts) {
      const g = mergeGeometries(list, false)
      for (const x of list) x.dispose()
      if (!g) continue
      g.computeBoundingSphere()
      const mesh = new THREE.Mesh(g, mat)
      mesh.name = `${name}:${mat.name}`
      mesh.castShadow = shadows && !mat.transparent && !Kit.lean.has(mat.name)
      mesh.receiveShadow = true
      mesh.userData.dynamic = true // already merged here: merge.ts leaves it alone
      this.tris += g.getAttribute('position').count / 3
      group.add(mesh)
    }
    this.parts.clear()
  }
}

const Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3()
function at(x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1): THREE.Matrix4 {
  return new THREE.Matrix4().compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), S.set(sx, sy, sz))
}

const rnd = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }

// ---------------- the village ----------------

interface Mats {
  ground: THREE.MeshStandardMaterial; cobble: THREE.MeshStandardMaterial; plaster: THREE.MeshStandardMaterial
  timber: THREE.MeshStandardMaterial; thatch: THREE.MeshStandardMaterial; stone: THREE.MeshStandardMaterial
  slate: THREE.MeshStandardMaterial; wood: THREE.MeshStandardMaterial; bark: THREE.MeshStandardMaterial
  iron: THREE.MeshStandardMaterial; cloth: THREE.MeshStandardMaterial; snow: THREE.MeshStandardMaterial
  dark: THREE.MeshStandardMaterial; post: THREE.MeshStandardMaterial
}

export function buildThornwick(t: Tracker, tier: string, fireLights: number, fireShadows = 0, halos = false, aa: AaMode = 'none'): Village {
  const group = new THREE.Group()
  group.name = 'thornwick'
  const r = rnd(1187)
  const dress = THORN.dressing[tier] ?? 0.6
  const std = (name: string, o: THREE.MeshStandardMaterialParameters = {}) => {
    const m = t.track(new THREE.MeshStandardMaterial({ roughness: 0.92, vertexColors: true, ...o }))
    m.name = name
    return m
  }
  const mats: Mats = {
    ground: std('ground', { color: 0x8f877c }),
    cobble: std('cobble', { color: 0x7f7a72 }),
    plaster: std('plaster', { color: 0xb3a998 }),
    timber: std('timber', { color: 0x4a3626 }),
    thatch: std('thatch', { color: 0x7a6a4c }),
    stone: std('stone', { color: 0x6d6a64 }),
    slate: std('slate', { color: 0x4a4744 }),
    wood: std('wood', { color: 0x5c4532 }),
    bark: std('bark', { color: 0x4d4034 }),
    iron: std('iron', { color: 0x1c1b1a, roughness: 0.6, metalness: 0.8 }),
    cloth: std('cloth', { color: 0xffffff, side: THREE.DoubleSide, roughness: 0.95 }),
    snow: std('snow', { color: 0xc9d0da, roughness: 0.8, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),
    dark: std('dark', { color: 0x0b0908, roughness: 1 }),
    post: std('post', { color: 0x2a1e14, roughness: 0.9 }),
  }
  // Realism Stage 3: surface variation, anti-tiling, micro detail per material (surface.ts; tier-switched)
  const surf: [THREE.MeshStandardMaterial[], SurfaceOpts][] = [
    [[mats.ground], { macro: 0.32, rough: 0.3, anti: true, detail: 0.55, sheen: 0.2 }],
    [[mats.cobble], { macro: 0.22, rough: 0.35, anti: true, detail: 0.45, sheen: 0.45 }],
    [[mats.plaster], { macro: 0.28, rough: 0.2, anti: true, detail: 0.35, sheen: 0.3 }],
    [[mats.thatch], { macro: 0.25, rough: 0.2, anti: true, detail: 0.4, sheen: 0.25 }],
    [[mats.stone, mats.slate], { macro: 0.22, rough: 0.3, anti: true, detail: 0.45, sheen: 0.5 }],
    [[mats.timber, mats.post, mats.wood], { macro: 0.18, rough: 0.25, detail: 0.35, sheen: 0.4 }],
    [[mats.bark], { macro: 0.2, rough: 0.2, detail: 0.35, sheen: 0.35 }],
    [[mats.snow], { macro: 0.12, rough: 0.25 }],
  ]
  for (const [ms, o] of surf) for (const m of ms) applySurface(m, tier, o)
  const boxes: Box[] = []
  const solid = (cx: number, cz: number, hw: number, hd: number, top: number) => boxes.push({ minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd, top })

  // ---- terrain ----
  const T = THORN.terrain, n = T.cells[tier] ?? 150
  const tg = new THREE.PlaneGeometry(T.size, T.size, n, n)
  tg.rotateX(-Math.PI / 2)
  {
    const p = tg.getAttribute('position')
    for (let i = 0; i < p.count; i++) p.setY(i, groundAt(p.getX(i), p.getZ(i)))
    tg.computeVertexNormals()
    metreUV(tg, THORN.tile.mud)
    shade(tg, (x, y, z) => {
      const out = outside(x, z)
      // Realism Stage 3: frost in specks and small crusts (LOOK_BIBLE: frozen mud with frost specks), not sheets
      const frost = smooth(0.6, 0.82, fbm(x * 0.33 + 2, z * 0.33 + 9)) * smooth(0.45, 0.75, fbm(x * 0.05 + 6, z * 0.05 + 3)) * smooth(-4, 10, out) * 0.3
      const damp = 1 - 0.35 * smooth(-0.15, -0.9, y) // low ground holds water: darker
      const v = (0.8 + 0.3 * fbm(x * 0.21, z * 0.21)) * damp * (1 - 0.28 * smooth(0, 12, out)) // the fields: darker, wetter earth
      // warm brown earth (LOOK_BIBLE #2b241d-#5a4a3a); the moon's blue would otherwise turn beige mud lilac
      return [v * (1 + frost * 0.9), v * 0.93 * (1 + frost * 1.05), v * 0.82 * (1 + frost * 1.45)]
    })
  }
  {
    // Realism Stage 3: where the leaf-strewn mud lies (surface.ts blends it in with a noisy edge): the fields and
    // hedgerows; the road out of the gate, the trodden ground inside the palisade and the marsh stay bare mud
    const p = tg.getAttribute('position'), w = new Float32Array(p.count)
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), out = outside(x, z)
      let k = smooth(3, 16, out) * (0.45 + 0.75 * fbm(x * 0.045 + 4, z * 0.045 + 1))
      k += smooth(-26, -12, out) * (1 - smooth(-12, -2, out)) * 0.35 * fbm(x * 0.2, z * 0.2) // a few leaves blown in under the wall
      if (z < 0) k *= smooth(2.5, 6, Math.abs(x)) // the road north from the gate
      k *= smooth(16, 30, Math.hypot(x - 70, z + 115)) // the marsh
      w[i] = Math.min(1, k)
    }
    tg.setAttribute('surfB', new THREE.BufferAttribute(w, 1))
  }
  const terrain = new THREE.Mesh(tg, mats.ground)
  terrain.name = 'terrain'
  terrain.receiveShadow = true
  group.add(terrain)

  // ---- regions (each merged on its own so it can be culled) ----
  const village = new Kit(), north = new Kit(), keep = new Kit(), church = new Kit(), fields = new Kit(), south = new Kit()
  const regionFor = (x: number, z: number) => (z < -30 ? north : x > 18 && z > 18 ? keep : x < -22 ? church : z > 25 ? south : village)

  // ---- the square: cobbles with a ragged edge, the well ----
  {
    const R = THORN.square.r
    const g = new THREE.CircleGeometry(R, 56)
    const p = g.getAttribute('position')
    for (let i = 1; i < p.count; i++) { const a = Math.atan2(p.getY(i), p.getX(i)); const k = 1 + (vnoise(Math.cos(a) * 3 + 4, Math.sin(a) * 3 + 4) - 0.5) * 0.25; p.setXY(i, p.getX(i) * k, p.getY(i) * k) }
    g.rotateX(-Math.PI / 2)
    for (let i = 0; i < p.count; i++) p.setY(i, groundAt(p.getX(i), p.getZ(i)) + 0.03)
    g.computeVertexNormals()
    metreUV(g, THORN.tile.cobble)
    shade(g, (x, _y, z) => { const d = Math.hypot(x, z) / R; const v = 0.95 - 0.35 * smooth(0.7, 1.05, d) + (fbm(x * 0.4, z * 0.4) - 0.5) * 0.3; return [v, v * 0.98, v * 0.95] })
    village.add(mats.cobble, g)
    // the well: a stone drum with a roofed winding frame
    const wx = -4, wz = 4
    const drum = new THREE.CylinderGeometry(1.15, 1.2, 0.85, 18, 2, true); drum.translate(0, 0.42, 0)
    village.add(mats.stone, shade(metreUV(drum, THORN.tile.stone * 0.5), (_x, y) => 0.6 + 0.4 * smooth(0, 0.8, y)), at(wx, 0, wz))
    const inner = new THREE.CylinderGeometry(0.9, 0.9, 0.85, 18, 1, true); inner.translate(0, 0.42, 0); inner.scale(-1, 1, 1)
    village.add(mats.stone, shade(metreUV(inner, THORN.tile.stone * 0.5), 0.35), at(wx, 0, wz))
    const lip = new THREE.RingGeometry(0.88, 1.22, 18); lip.rotateX(-Math.PI / 2); lip.translate(0, 0.86, 0)
    village.add(mats.stone, plain(metreUV(lip, 0.8), 0.8), at(wx, 0, wz))
    const water = new THREE.CircleGeometry(0.9, 14); water.rotateX(-Math.PI / 2); water.translate(0, 0.1, 0)
    village.add(mats.dark, water, at(wx, 0, wz))
    for (const s of [-1, 1]) village.add(mats.timber, plain(box(0.16, 2.3, 0.16, THORN.tile.timber), 0.8), at(wx + s * 1.05, 0, wz))
    village.add(mats.timber, plain(metreUV(new THREE.CylinderGeometry(0.09, 0.09, 2.3, 8).rotateZ(Math.PI / 2).translate(0, 1.65, 0), 1), 0.75), at(wx, 0, wz))
    gable(village, mats, wx, wz, 2.6, 1.4, 2.25, 0.55, 0, 'wood', 0.6)
    solid(wx, wz, 1.2, 1.2, 0.85)
  }

  // ---- houses ----
  const HOUSES: [number, number, number, number, number][] = [
    // x, z, width, depth, facing (quarter turns: 0 = door to +z)
    [-9.5, -49, 8, 5.4, 1], [9.5, -47, 7.5, 5, 3], [-9.5, -38, 7, 5, 1], [10, -36.5, 8.5, 5.6, 3], [-10, -27.5, 7.5, 5.2, 1], [9.5, -26, 7, 5, 3],
    [-19, -8, 8, 5.6, 1], [-18.5, 8, 7.5, 5.4, 1], [-6, 19.5, 8, 5.4, 2], [8, 19, 7.5, 5.2, 2], [19.5, 7, 8, 5.6, 3],
    [-27, -22, 7, 5, 0], [-40, -30, 8.5, 5.6, 0], [-52, -14, 7.5, 5.4, 1], [-53, 27, 7, 5, 1], [-22, 36, 8, 5.4, 2],
    [30, -30, 8, 5.4, 0], [44, -20, 7, 5, 3], [52, 2, 8.5, 5.6, 3], [-5, 40, 7.5, 5, 2], [8, 47, 8, 5.4, 2], [-38, 46, 7, 5, 0],
    [56, -42, 7, 5, 3], [-56, -44, 7.5, 5.2, 1],
  ]
  for (const [x, z, w, d, q] of HOUSES) house(regionFor(x, z), mats, x, z, w, d, q, r, solid)

  // ---- the smithy (18, -12): open on the square side, a stone hearth and an anvil ----
  {
    const sx = 18, sz = -12, k = village
    for (const [px, pz] of [[-3.5, 2.6], [3.5, 2.6], [-3.5, -2.6], [3.5, -2.6], [0, 2.6]]) k.add(mats.timber, shade(box(0.24, 3.1, 0.24, THORN.tile.timber), grime([0.85, 0.82, 0.78], 0.6, 3.1, 0.6)), at(sx + px, 0, sz + pz))
    k.add(mats.plaster, shade(box(7.2, 3.0, 0.25, THORN.tile.plaster, 4), grime([0.62, 0.58, 0.54], 1, 3, 0.45)), at(sx, 0, sz - 2.7))
    k.add(mats.plaster, shade(box(0.25, 3.0, 5.2, THORN.tile.plaster, 4), grime([0.62, 0.58, 0.54], 1, 3, 0.45)), at(sx + 3.6, 0, sz))
    k.add(mats.thatch, shade(box(8.2, 0.3, 6.6, THORN.tile.thatch), (_x, _y, z) => 0.55 + 0.25 * smooth(-3, 3, z)), at(sx, 3.25, sz, 0, -0.16))
    // hearth: stone block, a dark bed of coals
    k.add(mats.stone, shade(box(1.7, 0.85, 1.25, THORN.tile.stone * 0.5, 2), grime([0.5, 0.47, 0.44], 0.4, 0.85, 0.5)), at(sx - 1.4, 0, sz - 1.8))
    k.add(mats.dark, box(1.3, 0.05, 0.9, 1), at(sx - 1.4, 0.85, sz - 1.8))
    k.add(mats.stone, shade(box(0.7, 2.2, 0.7, THORN.tile.stone * 0.5), 0.4), at(sx - 1.4, 0.85, sz - 2.25))
    // anvil on a stump, a quench trough
    k.add(mats.bark, plain(metreUV(new THREE.CylinderGeometry(0.32, 0.36, 0.55, 10).translate(0, 0.27, 0), 0.6), 0.7), at(sx + 0.6, 0, sz - 0.6))
    k.add(mats.iron, plain(box(0.7, 0.26, 0.24, 1), 1), at(sx + 0.6, 0.55, sz - 0.6))
    k.add(mats.wood, plain(box(1.4, 0.5, 0.55, THORN.tile.wood), 0.65), at(sx + 2.3, 0, sz - 1.6))
    k.add(mats.dark, box(1.25, 0.02, 0.42, 1), at(sx + 2.3, 0.45, sz - 1.6))
    solid(sx - 1.4, sz - 1.8, 0.9, 0.65, 0.85); solid(sx, sz - 2.7, 3.6, 0.2, 9); solid(sx + 3.6, sz, 0.2, 2.6, 9)
  }

  // ---- market stalls round the square: posts, a board, a dyed awning ----
  for (const [x, z, rot, dye] of [[7, -6, 0.4, [0.48, 0.17, 0.13]], [-9, -4, -0.3, [0.2, 0.27, 0.37]], [9.5, 3, 1.4, [0.72, 0.68, 0.58]]] as [number, number, number, Rgb][]) {
    const m = at(x, groundAt(x, z), z, rot)
    for (const [px, pz, h] of [[-1.3, -0.7, 2.2], [1.3, -0.7, 2.2], [-1.3, 0.7, 1.8], [1.3, 0.7, 1.8]]) village.add(mats.timber, plain(box(0.1, h, 0.1, 1), 0.7), new THREE.Matrix4().multiplyMatrices(m, at(px, 0, pz)))
    village.add(mats.wood, plain(box(2.7, 0.08, 1.2, THORN.tile.wood), 0.75), new THREE.Matrix4().multiplyMatrices(m, at(0, 0.85, 0)))
    const aw = new THREE.PlaneGeometry(3.1, 1.9, 4, 2); aw.rotateX(-Math.PI / 2 + 0.22)
    const ap = aw.getAttribute('position'); for (let i = 0; i < ap.count; i++) ap.setY(i, ap.getY(i) + Math.sin(ap.getX(i) * 2.2) * 0.03)
    aw.computeVertexNormals()
    village.add(mats.cloth, plain(metreUV(aw, 1), mul(dye, 0.55)), new THREE.Matrix4().multiplyMatrices(m, at(0, 2.05, 0)))
    solid(x, z, 1.4, 0.8, 0.9)
  }

  // ---- the church and its yard (-36, 8) ----
  {
    const cx = -36, cz = 8, k = church
    const tint: Rgb = [0.78, 0.76, 0.72]
    k.add(mats.stone, shade(box(16, 6, 8, THORN.tile.stone, 5), grime(tint, 1.3, 6, 0.8)), at(cx, -0.2, cz))
    gable(k, mats, cx, cz, 16, 8, 5.8, 0.4, 0, 'slate', 0.75, 'stone')
    // west tower with a pyramid roof
    k.add(mats.stone, shade(box(5, 13, 5, THORN.tile.stone, 8), grime(tint, 1.3, 13, 0.85)), at(cx - 10, -0.2, cz))
    const py = new THREE.ConeGeometry(3.9, 4.5, 4, 1); py.rotateY(Math.PI / 4); py.translate(0, 2.25, 0)
    k.add(mats.slate, shade(metreUV(py, THORN.tile.wood), 0.6), at(cx - 10, 12.8, cz))
    // door (east end, facing the square) and narrow windows
    k.add(mats.wood, plain(box(1.6, 2.8, 0.2, THORN.tile.wood), 0.55), at(cx + 8.05, 0, cz, Math.PI / 2))
    k.add(mats.stone, plain(box(2.2, 0.3, 0.5, 1), 0.7), at(cx + 8.1, 2.8, cz, Math.PI / 2))
    for (const wx of [-5, -1.5, 2, 5.5]) for (const s of [-1, 1]) k.add(mats.dark, box(0.55, 1.6, 0.1, 1), at(cx + wx, 2.6, cz + s * 4.02))
    solid(cx, cz, 8, 4, 99); solid(cx - 10, cz, 2.5, 2.5, 99)
    // the yard: a low rubble wall and grave markers (instanced below)
    for (const [x0, z0, x1, z1] of [[-46, 13, -24, 13], [-46, 28, -24, 28], [-46, 13, -46, 28], [-24, 13, -24, 18.5], [-24, 22, -24, 28]]) {
      const len = Math.hypot(x1 - x0, z1 - z0)
      k.add(mats.stone, shade(box(len, 0.9, 0.55, THORN.tile.stone * 0.6, 2), grime(tint, 0.5, 0.9, 0.9)), at((x0 + x1) / 2, groundAt((x0 + x1) / 2, (z0 + z1) / 2) - 0.1, (z0 + z1) / 2, Math.atan2(-(z1 - z0), x1 - x0)))
    }
    solid(-35, 13, 11, 0.3, 0.9); solid(-35, 28, 11, 0.3, 0.9); solid(-46, 20.5, 0.3, 7.5, 0.9)
    torchPost(k, mats, -27.2, 5.5)
  }

  // ---- the Old Keep (35, 40): curtain wall, gate, an 18 m tower with the Beacon's pyre ----
  {
    const kx = 35, kz = 40, half = 14, H = 8, k = keep
    const tint: Rgb = [0.72, 0.7, 0.67]
    const run = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, rot = Math.atan2(-(z1 - z0), x1 - x0)
      k.add(mats.stone, shade(box(len, H, 2, THORN.tile.stone, 6), grime(tint, 1.4, H, 0.9)), at(mx, -0.3, mz, rot))
      for (let s = -len / 2 + 0.6; s < len / 2 - 0.3; s += 1.5) k.add(mats.stone, shade(box(0.8, 0.9, 0.5, THORN.tile.stone * 0.5), 0.7), new THREE.Matrix4().multiplyMatrices(at(mx, H - 0.3, mz, rot), at(s, 0, 0.75)))
      solid(mx, mz, Math.abs(x1 - x0) / 2 + 1, Math.abs(z1 - z0) / 2 + 1, 99)
    }
    run(kx - half, kz - half, kx - 2.5, kz - half); run(kx + 2.5, kz - half, kx + half, kz - half)
    run(kx - half, kz + half, kx + half, kz + half); run(kx - half, kz - half, kx - half, kz + half); run(kx + half, kz - half, kx + half, kz + half)
    // gate arch over the opening
    k.add(mats.stone, shade(box(6, 2.4, 2.4, THORN.tile.stone), 0.65), at(kx, H - 2.6, kz - half))
    k.add(mats.wood, plain(box(2.4, 4.6, 0.15, THORN.tile.wood), 0.5), at(kx - 2.6, 0, kz - half + 1.6, 1.1))
    // the tower
    k.add(mats.stone, shade(box(7, 18, 7, THORN.tile.stone, 10), grime(tint, 1.5, 18, 0.8)), at(kx, -0.3, kz + 1))
    for (const [ox, oz, w, d] of [[0, -3.3, 7, 0.4], [0, 3.3, 7, 0.4], [-3.3, 0, 0.4, 7], [3.3, 0, 0.4, 7]]) {
      const cnt = 4
      for (let i = 0; i < cnt; i++) {
        const f = (i + 0.5) / cnt - 0.5
        k.add(mats.stone, shade(box(w > 1 ? 0.9 : 0.4, 1.1, d > 1 ? 0.9 : 0.4, THORN.tile.stone * 0.5), 0.7), at(kx + ox + (w > 1 ? f * w : 0), 17.7, kz + 1 + oz + (d > 1 ? f * d : 0)))
      }
    }
    for (const sx of [-1, 1]) for (const y of [6, 11, 15]) k.add(mats.dark, box(0.4, 1.3, 0.1, 1), at(kx + sx * 1.6, y, kz + 1 - 3.52))
    // the Beacon's pyre, unlit (the Beacon is a later step)
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; k.add(mats.bark, plain(metreUV(new THREE.CylinderGeometry(0.08, 0.1, 1.6, 5).translate(0, 0.8, 0), 0.6), 0.6), at(kx + Math.cos(a) * 0.5, 17.7, kz + 1 + Math.sin(a) * 0.5, 0, Math.cos(a) * 0.35, Math.sin(a) * 0.35)) }
    solid(kx, kz + 1, 3.5, 3.5, 99)
  }

  // ---- the palisade, wall-walk, gatehouse, ditch stakes ----
  const P = THORN.palisade
  const logs: THREE.Matrix4[][] = [], stakes: THREE.Matrix4[] = []
  const side = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n2 = Math.floor(len / 0.38)
    const run: THREE.Matrix4[] = [] // one instanced mesh per run, so runs out of view (and out of the shadow box) are culled
    logs.push(run)
    for (let i = 0; i <= n2; i++) {
      const f = i / n2, x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f
      const rad = P.logR[0] + r() * (P.logR[1] - P.logR[0]), h = P.logH[0] + r() * (P.logH[1] - P.logH[0])
      run.push(at(x + (r() - 0.5) * 0.06, groundAt(x, z) - 0.3, z + (r() - 0.5) * 0.06, r() * 6, (r() - 0.5) * 0.04, (r() - 0.5) * 0.04, rad / 0.19, h / 4.5, rad / 0.19))
    }
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2
    solid(mx, mz, Math.abs(x1 - x0) / 2 + 0.3, Math.abs(z1 - z0) / 2 + 0.3, 99)
  }
  side(-P.x, -P.z, -P.gateHalf - 1.6, -P.z); side(P.gateHalf + 1.6, -P.z, P.x, -P.z)
  side(-P.x, P.z, P.x, P.z); side(-P.x, -P.z, -P.x, P.z); side(P.x, -P.z, P.x, P.z)
  for (let x = -P.x + 2; x < P.x - 2; x += 1.3) {
    if (Math.abs(x) < 7) continue
    const z = -P.z - 4.2 - r() * 1.2
    stakes.push(at(x + (r() - 0.5) * 0.4, groundAt(x, z) - 0.2, z, r() * 6, -0.75 + (r() - 0.5) * 0.2, (r() - 0.5) * 0.25, 1, 0.85 + r() * 0.3, 1))
  }
  {
    // wall-walk behind the north wall (spot 'wallwalk'), on posts, with a ladder by the gate
    const W = THORN.wallWalk, k = north
    for (const s of [-1, 1]) {
      const x0 = s * 5.2, x1 = s * W.x, len = Math.abs(x1 - x0), mx = (x0 + x1) / 2
      k.add(mats.wood, shade(box(len, 0.12, 1.5, THORN.tile.wood), 0.7), at(mx, W.y - 0.12, -P.z + 1.25))
      for (let x = Math.min(x0, x1); x <= Math.max(x0, x1) + 0.01; x += 2.4) for (const dz of [0.6, 1.9]) k.add(mats.timber, plain(box(0.18, W.y, 0.18, THORN.tile.timber), 0.75), at(x, 0, -P.z + dz))
    }
    for (let y = 0.35; y < W.y; y += 0.38) k.add(mats.timber, plain(box(0.55, 0.06, 0.06, 1), 0.7), at(-8, y, -P.z + 2.4))
    for (const s of [-1, 1]) k.add(mats.timber, plain(box(0.07, W.y + 0.8, 0.07, 1), 0.7), at(-8 + s * 0.3, 0, -P.z + 2.4))
    // gatehouse: two timber towers on stone feet, a fighting deck over the gate, gate leaves open inward
    for (const s of [-1, 1]) {
      const gx = s * (P.gateHalf + 1.6)
      k.add(mats.stone, shade(box(3.4, 1.2, 3.4, THORN.tile.stone * 0.6, 2), grime([0.7, 0.68, 0.64], 0.6, 1.2, 1)), at(gx, -0.2, -P.z))
      k.add(mats.wood, shade(box(3.1, 6.2, 3.1, THORN.tile.wood, 5), grime([0.72, 0.66, 0.6], 1.2, 7.1, 0.7)), at(gx, 0.9, -P.z))
      for (const [ox, oz] of [[-1.55, -1.55], [1.55, -1.55], [-1.55, 1.55], [1.55, 1.55]]) k.add(mats.timber, plain(box(0.26, 7.6, 0.26, THORN.tile.timber), 0.75), at(gx + ox, 0, -P.z + oz))
      const py = new THREE.ConeGeometry(2.7, 2.2, 4, 1); py.rotateY(Math.PI / 4); py.translate(0, 1.1, 0)
      k.add(mats.thatch, shade(metreUV(py, THORN.tile.thatch), 0.65), at(gx, 7.5, -P.z))
      k.add(mats.dark, box(0.9, 0.5, 0.1, 1), at(gx, 5.2, -P.z - 1.57))
      solid(gx, -P.z, 1.75, 1.75, 99)
      const leaf = box(P.gateHalf, 3.6, 0.16, THORN.tile.wood); leaf.translate(-s * P.gateHalf / 2, 0, 0)
      k.add(mats.wood, plain(leaf, 0.6), at(s * P.gateHalf, 0, -P.z + 0.6, s * 1.2))
    }
    k.add(mats.wood, shade(box(2 * P.gateHalf + 0.4, 0.25, 3, THORN.tile.wood), 0.65), at(0, 4.9, -P.z))
    k.add(mats.wood, plain(box(2 * P.gateHalf + 0.4, 1.0, 0.12, THORN.tile.wood), 0.6), at(0, 5.15, -P.z - 1.45))
  }

  // ---- fires: torches up the north road and at the gate, braziers in the square, the forge ----
  const flameTex = paintTexture(t, 64, (g, s) => {
    const gr = g.createRadialGradient(s / 2, s * 0.62, 1, s / 2, s * 0.6, s / 2)
    gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.25, 'rgba(255,170,70,0.9)'); gr.addColorStop(0.6, 'rgba(200,70,20,0.35)'); gr.addColorStop(1, 'rgba(120,30,0,0)')
    g.fillStyle = gr; g.fillRect(0, 0, s, s)
  })
  const fires = new FireLights(t, fireLights, fireShadows, halos)
  group.add(fires.group)
  const torches: Torch[] = []
  const addFire = (kind: FireKind, x: number, y: number, z: number, size: number) => {
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }))
    flame.position.set(x, y, z)
    group.add(flame)
    const pos = new THREE.Vector3(x, y + (kind === 'brazier' ? 0.17 : 0.05), z)
    torches.push({ pos, src: fires.add(kind, pos, groundAt(x, z)), flame, size })
  }
  const torchAt = (k: Kit, x: number, z: number) => { torchPost(k, mats, x, z); addFire('torch', x, groundAt(x, z) + 2.45, z, 1) }
  const brazierAt = (k: Kit, x: number, z: number) => {
    const y = groundAt(x, z)
    const bowl = new THREE.CylinderGeometry(0.42, 0.22, 0.3, 12, 1, true); bowl.translate(0, 0.85, 0)
    k.add(mats.iron, bowl, at(x, y, z))
    k.add(mats.iron, new THREE.CylinderGeometry(0.05, 0.12, 0.75, 6).translate(0, 0.37, 0), at(x, y, z))
    solid(x, z, 0.42, 0.42, y + 1)
    addFire('brazier', x, y + 1.3, z, 1.7)
  }
  torchAt(north, -3.4, -56.6); torchAt(north, 3.4, -56.6)
  brazierAt(fields, -5.2, -65); brazierAt(fields, 5.2, -65)
  torchAt(north, 3.4, -43); torchAt(north, -3.4, -31); torchAt(north, 3.4, -19)
  brazierAt(village, -6, -3); brazierAt(village, 7, 6)
  addFire('forge', 16.6, 1.05, -13.8, 1.2)
  addFire('torch', -27.2, groundAt(-27.2, 5.5) + 2.45, 5.5, 1)
  brazierAt(keep, 31.5, 24); brazierAt(keep, 38.5, 24)

  // ---- outside: the dead-cart and plague pit, the jetty, a scarecrow ----
  {
    const k = fields
    const y = groundAt(-44, -92)
    k.add(mats.wood, shade(box(2.4, 0.5, 1.3, THORN.tile.wood), 0.55), at(-44, y + 0.55, -92, 0.5, 0, 0.12))
    for (const s of [-1, 1]) k.add(mats.wood, plain(metreUV(new THREE.CylinderGeometry(0.55, 0.55, 0.08, 12).rotateX(Math.PI / 2), 0.6), 0.5), at(-44 + Math.sin(0.5) * s * 0.75, y + 0.5, -92 + Math.cos(0.5) * s * 0.75, 0.5 + Math.PI / 2))
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9, d = 1.5 + r() * 2.2, x = -50 + Math.cos(a) * d, z = -95 + Math.sin(a) * d
      const s = new THREE.CapsuleGeometry(0.22, 1.3, 3, 6); s.rotateZ(Math.PI / 2)
      k.add(mats.cloth, plain(metreUV(s, 0.6), [0.62, 0.6, 0.55]), at(x, groundAt(x, z) + 0.16, z, r() * 3, 0, 0, 1, 0.7, 1))
    }
    // lime spread round the pit
    const lime = new THREE.CircleGeometry(5.5, 20); lime.rotateX(-Math.PI / 2)
    const lp = lime.getAttribute('position'); for (let i = 0; i < lp.count; i++) lp.setY(i, groundAt(lp.getX(i) - 50, lp.getZ(i) - 95) + 0.04)
    lime.computeVertexNormals()
    k.add(mats.snow, shade(metreUV(lime, 2), (x, _y, z) => smooth(5.5, 2, Math.hypot(x, z)) * 0.9 + 0.1), at(-50, 0, -95))
    // scarecrow
    const sx = -14, sz = -92, sy = groundAt(sx, sz)
    k.add(mats.timber, plain(box(0.12, 2.6, 0.12, 1), 0.7), at(sx, sy, sz))
    k.add(mats.timber, plain(box(1.6, 0.1, 0.1, 1), 0.7), at(sx, sy + 1.9, sz))
    k.add(mats.cloth, plain(metreUV(new THREE.SphereGeometry(0.22, 8, 6), 0.5), [0.58, 0.5, 0.38]), at(sx, sy + 2.45, sz))
    k.add(mats.cloth, plain(box(0.8, 0.9, 0.3, 0.6), [0.3, 0.24, 0.18]), at(sx, sy + 1.2, sz))
    // the broken jetty into the marsh
    for (let i = 0; i < 9; i++) {
      const jx = 52 + i * 1.6, jz = -100 - i * 1.0, jy = Math.max(-0.55, groundAt(jx, jz))
      if (i !== 6) k.add(mats.wood, shade(box(1.6, 0.08, 1.4, THORN.tile.wood), 0.5), at(jx, jy + 0.45, jz, 0.56, 0, i > 6 ? 0.2 : (r() - 0.5) * 0.05))
      if (i % 2 === 0) for (const s of [-1, 1]) k.add(mats.timber, plain(box(0.14, 1.4, 0.14, 1), 0.5), at(jx + s * 0.55, jy - 0.6, jz - s * 0.4))
    }
  }

  // ---- snow lying in the lee of walls and in the field furrows ----
  {
    const blobs: [number, number, number, number][] = []
    for (const [x, z, w, , q] of HOUSES) { const nz = q === 2 ? 1 : -1; blobs.push([x + (r() - 0.5) * w * 0.4, z + nz * 3.6, w * 0.5, 1.6]) }
    for (let i = 0; i < 70 * Math.max(0.5, dress); i++) { const x = (r() - 0.5) * 250, z = -64 - r() * 90; blobs.push([x, z, 2 + r() * 5, 1.5 + r() * 3]) }
    for (let x = -66; x < 66; x += 7) if (Math.abs(x) > 8) blobs.push([x + r() * 3, P.z - 1.6, 3.2, 1.2])
    for (const [bx, bz, sx2, sz2] of blobs) {
      const g = new THREE.PlaneGeometry(2, 2, 6, 6); g.rotateX(-Math.PI / 2)
      const p = g.getAttribute('position')
      for (let i = 0; i < p.count; i++) { const x = bx + p.getX(i) * sx2, z = bz + p.getZ(i) * sz2; p.setXYZ(i, x, groundAt(x, z) + 0.03, z) }
      g.computeVertexNormals()
      metreUV(g, THORN.tile.snow)
      shade(g, (x, _y, z) => { const d = Math.hypot((x - bx) / sx2, (z - bz) / sz2); return Math.max(0, 1 - smooth(0.25 + vnoise(x * 0.8, z * 0.8) * 0.4, 1, d)) })
      ;(regionFor(bx, bz) === village ? village : bz < -60 ? fields : regionFor(bx, bz)).add(mats.snow, g)
    }
  }

  // ---- puddles and ruts on the north road and in the square ----
  const puddleTex = paintTexture(t, 128, (g, s) => {
    g.clearRect(0, 0, s, s)
    for (let i = 0; i < 7; i++) {
      const x = s / 2 + (r() - 0.5) * s * 0.35, y = s / 2 + (r() - 0.5) * s * 0.35, rad = s * (0.16 + r() * 0.14)
      const gr = g.createRadialGradient(x, y, rad * 0.6, x, y, rad)
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill()
    }
  }, 1, false)
  const puddleMat = t.track(new THREE.MeshStandardMaterial({ color: WET.puddle.color, roughness: WET.puddle.roughness, alphaMap: puddleTex, transparent: true, opacity: WET.puddle.opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }))
  puddleMat.name = 'puddle'
  {
    const geos: THREE.BufferGeometry[] = []
    const add = (x: number, z: number, sx2: number, sz2: number, rot: number) => {
      const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); g.scale(sx2, 1, sz2); g.rotateY(rot); g.translate(x, groundAt(x, z) + 0.035, z)
      geos.push(g)
    }
    for (let z = -88; z < -14; z += 2.2 + r() * 3) for (const s of [-1, 1]) if (r() < 0.55) add(s * (0.85 + r() * 0.2), z, 0.5 + r() * 0.3, 1.6 + r() * 2.2, (r() - 0.5) * 0.15)
    for (let i = 0; i < 9; i++) add((r() - 0.5) * 18, (r() - 0.5) * 18, 1.2 + r() * 1.6, 0.9 + r() * 1.1, r() * 3)
    for (let i = 0; i < 6; i++) add(-6 + (r() - 0.5) * 30, -70 - r() * 30, 1.4 + r() * 2, 1 + r() * 1.5, r() * 3)
    const pg = mergeGeometries(geos, false)
    for (const g of geos) g.dispose()
    const pm = new THREE.Mesh(pg, puddleMat)
    pm.name = 'puddles'
    pm.receiveShadow = true
    pm.userData.dynamic = true
    group.add(pm)
    // the marsh: still black water in the basin
    const wg = new THREE.CircleGeometry(27, 48); wg.rotateX(-Math.PI / 2)
    const wp = wg.getAttribute('position')
    for (let i = 1; i < wp.count; i++) { const a = Math.atan2(wp.getZ(i), wp.getX(i)); const k = 0.85 + vnoise(Math.cos(a) * 2 + 9, Math.sin(a) * 2 + 9) * 0.3; wp.setX(i, wp.getX(i) * k); wp.setZ(i, wp.getZ(i) * k) }
    wg.translate(70, -0.55, -115)
    const water = new THREE.Mesh(wg, t.track(new THREE.MeshStandardMaterial({ color: 0x0b0e0f, roughness: 0.04, metalness: 0, envMapIntensity: 1.2 })))
    water.name = 'marsh-water'
    water.receiveShadow = true
    group.add(water)
  }

  // ---- instanced kinds: logs, stakes, graves, trees, firs, hedges, grass, reeds ----
  // Realism Stage 3: alpha cards and far vegetation stay out of the High AO normal pass (cards would print as solid
  // quads there, and they cost ~100k triangles)
  const noAo = (m: THREE.Object3D | null) => { if (m) m.userData.noAo = true }
  const inst = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], shadow = true) => {
    if (!list.length) return null
    const m = new THREE.InstancedMesh(geo, mat, list.length)
    list.forEach((x, i) => m.setMatrixAt(i, x))
    m.instanceMatrix.needsUpdate = true
    m.computeBoundingSphere()
    m.name = name
    m.castShadow = shadow; m.receiveShadow = true
    m.userData.dynamic = true
    t.track(geo)
    group.add(m)
    return m
  }
  {
    // palisade log: a 6-sided split log with a sharpened top
    // 18 triangles: an open 6-sided shaft and a sharpened tip (no caps: nobody sees the bottom)
    const shaft = new THREE.CylinderGeometry(0.19, 0.19, 4.5, 6, 1, true); shaft.translate(0, 2.25, 0)
    const tip = new THREE.ConeGeometry(0.19, 0.4, 6, 1, true); tip.translate(0, 4.7, 0)
    const lg = mergeGeometries([shaft, tip], false)!; shaft.dispose(); tip.dispose()
    metreUV(lg, THORN.tile.bark)
    shade(lg, (_x, y) => 0.55 + 0.4 * smooth(0.2, 1.6, y) - 0.15 * smooth(4.2, 4.9, y))
    logs.forEach((run, i) => inst(`palisade${i}`, i === 0 ? lg : lg.clone(), mats.bark, run))
    const sg = new THREE.CylinderGeometry(0.01, 0.09, 2.0, 5); sg.translate(0, 1.0, 0); metreUV(sg, THORN.tile.bark); shade(sg, (_x, y) => 0.5 + 0.35 * smooth(0, 1.4, y))
    inst('stakes', sg, mats.bark, stakes, tier === 'ultra')
    // grave markers (headstones and crosses) in the church yard
    const graves: THREE.Matrix4[] = [], crosses: THREE.Matrix4[] = []
    for (let gx = -44; gx < -26; gx += 2.1) for (let gz = 15.5; gz < 27; gz += 2.4) {
      if (r() < 0.25) continue
      const m = at(gx + (r() - 0.5) * 0.6, groundAt(gx, gz) - 0.1, gz + (r() - 0.5) * 0.5, (r() - 0.5) * 0.25, (r() - 0.5) * 0.18, (r() - 0.5) * 0.16, 0.8 + r() * 0.5, 0.7 + r() * 0.6, 1)
      ;(r() < 0.6 ? graves : crosses).push(m)
    }
    const hs = new THREE.BoxGeometry(0.55, 0.9, 0.12, 1, 2, 1); hs.translate(0, 0.45, 0)
    const hp = hs.getAttribute('position'); for (let i = 0; i < hp.count; i++) if (hp.getY(i) > 0.85) hp.setX(i, hp.getX(i) * 0.75)
    hs.computeVertexNormals(); metreUV(hs, 0.8); shade(hs, (_x, y) => 0.45 + 0.4 * smooth(0, 0.7, y))
    inst('graves', hs, mats.stone, graves)
    const cr = mergeGeometries([new THREE.BoxGeometry(0.1, 1.1, 0.1).translate(0, 0.55, 0), new THREE.BoxGeometry(0.55, 0.1, 0.1).translate(0, 0.82, 0)], false)!
    metreUV(cr, 0.6); shade(cr, (_x, y) => 0.4 + 0.3 * smooth(0, 1, y))
    inst('crosses', cr, mats.timber, crosses, tier === 'ultra')

    // bare winter trees: three variants (one draw call each)
    const treeAt: THREE.Matrix4[][] = [[], [], []]
    const nTrees = Math.round(THORN.trees * dress)
    for (let i = 0; i < nTrees; i++) {
      let x: number, z: number
      const u = r()
      if (u < 0.55) { x = -112 - r() * 45; z = -150 + r() * 260 } // the forest edge
      else if (u < 0.75) { x = 40 + r() * 70; z = -150 + r() * 60 } // round the marsh
      else if (u < 0.92) { x = (r() - 0.5) * 220; z = -70 - r() * 80; if (Math.abs(x) < 12) x += 24 } // hedgerow trees in the fields
      else { x = (r() - 0.5) * 120; z = (r() - 0.5) * 100; if (Math.abs(x) < 20 && Math.abs(z) < 20) x += 30; if (Math.abs(x) < 6 && z < -10) x += 12 }
      const s = 0.8 + r() * 0.6
      treeAt[i % 3].push(at(x, groundAt(x, z) - 0.2, z, r() * 6, (r() - 0.5) * 0.06, (r() - 0.5) * 0.06, s, s * (0.9 + r() * 0.25), s))
    }
    // far vegetation casts moon shadows only on High/Ultra (on phones that would draw every tree twice)
    const bigShadows = tier === 'high' || tier === 'ultra'
    // Realism Stage 3: only trees near the village and fields cast; the far forest edge (x < -100) casts none (it was
    // half the trees, drawn into all three cascades for shadows nobody sees)
    for (let v = 0; v < 3; v++) {
      const geo = bareTree(rnd(31 + v * 17), tier), p = new THREE.Vector3()
      const near = treeAt[v].filter((m) => p.setFromMatrixPosition(m).x > -100), far = treeAt[v].filter((m) => p.setFromMatrixPosition(m).x <= -100)
      const a = inst(`trees${v}`, geo, mats.bark, near, bigShadows); if (a) sway(a.material as THREE.Material, mats)
      const b = inst(`trees${v}far`, geo, mats.bark, far, false); if (b) { sway(b.material as THREE.Material, mats); b.userData.noAo = true }
    }
    // firs at the forest edge
    const firAt: THREE.Matrix4[] = []
    for (let i = 0; i < Math.round(THORN.firs * dress); i++) { const x = -118 - r() * 40, z = -150 + r() * 250, s = 0.8 + r() * 0.7; firAt.push(at(x, groundAt(x, z) - 0.2, z, r() * 6, 0, 0, s, s * (0.9 + r() * 0.3), s)) }
    const firMat = std('fir', { color: 0x1d241b, roughness: 0.95 })
    noAo(inst('firs', firTree(), firMat, firAt, false)) // all at the far forest edge (x < -118): no shadow anyone sees
    // hedgerows along the field edges
    const hedgeAt: THREE.Matrix4[] = []
    const hedge = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0), cnt = Math.round(len / 1.7)
      for (let i = 0; i < cnt; i++) { if (r() < 0.12) continue; const f = i / cnt, x = x0 + (x1 - x0) * f + (r() - 0.5), z = z0 + (z1 - z0) * f + (r() - 0.5); const s = 0.9 + r() * 0.8; hedgeAt.push(at(x, groundAt(x, z) - 0.15, z, r() * 6, 0, 0, s * 1.3, s * (0.7 + r() * 0.4), s * 1.1)) }
    }
    hedge(-105, -100, -12, -100); hedge(12, -100, 105, -100); hedge(-45, -70, -45, -150); hedge(45, -70, 45, -98); hedge(-105, -70, -20, -70); hedge(20, -70, 105, -70)
    hedge(-105, 66, 105, 66)
    const hedgeMat = std('hedge', { color: 0x2b2a1f, roughness: 1 })
    noAo(inst('hedges', hedgeBlob(rnd(77), bigShadows ? 1 : 0), hedgeMat, hedgeAt, tier === 'ultra')) // hedge shadows: Ultra only (252k triangles across the High cascades, barely seen by moonlight)
    // stubble and winter grass in the fields, reeds round the marsh (alpha cards, swaying)
    const grassAt: THREE.Matrix4[] = [], reedAt: THREE.Matrix4[] = []
    for (let i = 0; i < Math.round(THORN.grass * dress); i++) {
      const x = (r() - 0.5) * 230, z = -64 - r() * 100
      if (Math.abs(x) < 3 || Math.hypot(x - 70, z + 115) < 24) continue
      const s = 0.7 + r() * 0.7
      grassAt.push(at(x, groundAt(x, z) - 0.03, z, r() * 6, 0, 0, s, s * (0.6 + r() * 0.8), s))
    }
    for (let i = 0; i < Math.round(1100 * dress); i++) { // tufts along the inside foot of the palisade and the house walls
      const u = r()
      let x: number, z: number
      if (u < 0.6) { const sd = Math.floor(r() * 4); const f = (r() - 0.5) * 2; x = sd < 2 ? f * (P.x - 1) : (sd === 2 ? -1 : 1) * (P.x - 1.2 - r()); z = sd < 2 ? (sd === 0 ? -1 : 1) * (P.z - 1.2 - r()) : f * (P.z - 1) }
      else { x = (r() - 0.5) * 135; z = (r() - 0.5) * 115; if (Math.hypot(x, z) < THORN.square.r + 1 || Math.abs(x) < 2.5) continue }
      const s = 0.5 + r() * 0.6
      grassAt.push(at(x, groundAt(x, z) - 0.03, z, r() * 6, 0, 0, s, s * (0.5 + r() * 0.6), s))
    }
    for (let i = 0; i < Math.round(THORN.reeds * dress); i++) {
      const a = r() * Math.PI * 2, d = 14 + r() * 18, x = 70 + Math.cos(a) * d, z = -115 + Math.sin(a) * d
      const s = 0.7 + r() * 0.5
      reedAt.push(at(x, Math.max(-0.6, groundAt(x, z)) - 0.05, z, r() * 6, 0, 0, s, s * (0.8 + r() * 0.5), s))
    }
    const grassMat = std('grass', { color: 0x8a8060, side: THREE.DoubleSide, roughness: 1, alphaMap: bladeTexture(t, r, 0.5), vertexColors: true })
    cutout(grassMat, aa, 0.45)
    sway(grassMat, mats)
    noAo(inst('grass', cards(0.9, 0.55, (_x, y) => [0.45 + 0.45 * y, 0.42 + 0.4 * y, 0.32 + 0.28 * y]), grassMat, grassAt, false))
    const reedMat = std('reeds', { color: 0x8a7c58, side: THREE.DoubleSide, roughness: 1, alphaMap: bladeTexture(t, r, 0.95), vertexColors: true })
    cutout(reedMat, aa, 0.45)
    sway(reedMat, mats)
    noAo(inst('reeds', cards(0.8, 1.25, (_x, y) => [0.18 + 0.32 * y, 0.17 + 0.28 * y, 0.12 + 0.18 * y]), reedMat, reedAt, false))
  }

  // High draws every caster into 3 cascades: details whose moon shadows hardly show cast none below Ultra
  Kit.lean = tier === 'ultra' ? new Set(['cobble']) : new Set(['cobble', 'dark', 'iron', 'snow', 'timber', 'post']) // cobbles are flat paving: never a visible shadow
  village.build(group, 'village'); north.build(group, 'north'); keep.build(group, 'keep'); church.build(group, 'church'); south.build(group, 'south'); fields.build(group, 'fields')
  t.track(group)

  // a few barrels and a stack of firewood by the houses (the packed barrel model replaces the stand-ins)
  const barrelMat = mats.wood
  const standIns: THREE.Mesh[] = [], spots: { x: number; y: number; z: number; rot: number }[] = []
  // one shared, tracked shape: the stand-ins are made after t.track(group), so untracked ones leaked on leave (memcheck)
  const barrelGeo = t.track(new THREE.CylinderGeometry(0.32, 0.36, 0.9, 14))
  for (const [x, z] of [[-6.2, -46.5], [-6.0, -45.7], [13.4, -33.8], [6.6, -24], [-14.6, -6], [14.6, 9.2], [-12.4, 2.8], [21.5, -9.2], [21.8, -10]]) {
    const b = new THREE.Mesh(barrelGeo, barrelMat)
    const y = groundAt(x, z)
    b.position.set(x, y + 0.45, z); b.castShadow = b.receiveShadow = true
    b.userData.dynamic = true
    group.add(b)
    standIns.push(b)
    spots.push({ x, y, z, rot: x * 1.7 })
    solid(x, z, 0.33, 0.33, y + 0.9)
  }

  // more detail: photo-scanned rocks, stumps, fallen trunks and dead branches out in the fields and up the hills
  // (frosted, cold), crates and buckets by the barrels in the village (engine/scanprops.ts)
  {
    const r2 = rnd(4242), D = THORN.scans, dress = THORN.dressing[tier] ?? 1
    const field = (): [number, number] | null => {
      const x = (r2() - 0.5) * 300, z = (r2() - 0.5) * 300, out = outside(x, z)
      if (out < 11 || Math.hypot(x - 70, z + 115) < 32 || (z < 0 && Math.abs(x) < 7)) return null // the ditch, the marsh, the road
      return [x, z]
    }
    const scatter = (n: number, pose: (x: number, z: number) => THREE.Matrix4): THREE.Matrix4[] => {
      const out: THREE.Matrix4[] = []
      for (let i = 0, k = Math.round(n * dress); i < k * 3 && out.length < k; i++) { const p = field(); if (p) out.push(pose(p[0], p[1])) }
      return out
    }
    const frost = 0xaeb3ba, big = tier === 'high' || tier === 'ultra'
    const sets = [
      { id: 'rock_moss_set_01', poses: scatter(D.rocks, (x, z) => scanPose(x, groundAt(x, z) - 0.25, z, r2() * 6.3, 0.55 + r2() * 0.5)), cast: big, tint: frost },
      { id: 'rock_moss_set_02', poses: scatter(D.rocks, (x, z) => scanPose(x, groundAt(x, z) - 0.2, z, r2() * 6.3, 0.55 + r2() * 0.5)), cast: big, tint: frost },
      { id: 'tree_stump_01', poses: scatter(D.stumps, (x, z) => scanPose(x, groundAt(x, z) - 0.08, z, r2() * 6.3, 0.8 + r2() * 0.5)), cast: big, tint: 0x9a968e },
      { id: 'dead_tree_trunk', poses: scatter(D.trunks, (x, z) => scanPose(x, groundAt(x, z) - 0.06, z, r2() * 6.3, 1 + r2() * 0.8, 0, (r2() - 0.5) * 0.1)), cast: big, tint: 0x8f8a82 },
      { id: 'dry_branches_medium_01', poses: scatter(D.branches, (x, z) => scanPose(x, groundAt(x, z) - 0.03, z, r2() * 6.3, 0.9 + r2() * 0.7)), tint: 0x8a8478 },
      // by the village barrels: a crate or a bucket each
      { id: 'wooden_crate_02', poses: spots.filter((_, i) => i % 2 === 0).map((p, i) => { const a = p.rot + 1.2; return scanPose(p.x + Math.cos(a) * 0.95, groundAt(p.x + Math.cos(a) * 0.95, p.z + Math.sin(a) * 0.95), p.z + Math.sin(a) * 0.95, a + i, 1) }), cast: true, tint: 0x8c8278 },
      { id: 'wooden_bucket_01', poses: spots.filter((_, i) => i % 2 === 1).map((p) => { const a = p.rot - 1.4; const tip = r2() < 0.3 ? 1.5 : 0; return scanPose(p.x + Math.cos(a) * 0.7, groundAt(p.x + Math.cos(a) * 0.7, p.z + Math.sin(a) * 0.7) + (tip ? 0.17 : 0), p.z + Math.sin(a) * 0.7, a, 1, tip) }), tint: 0x8c8278 },
    ]
    void placeScans(group, sets, (o) => t.track(o), () => !t.gone, 'thorn-scan')
    // WW map pass: the Fogline terrain pass's shattered trees, broken fences and ruined farmsteads (4 draw calls)
    const F = THORN.field, r3 = rnd(1918), poses: [FieldProp, THREE.Matrix4][] = []
    const at = (): [number, number] => [(r3() - 0.5) * 300, (r3() - 0.5) * 300]
    const clearOf = (pad: number) => (x: number, z: number) => outside(x, z) > 12 + pad && Math.hypot(x - 70, z + 115) > 34 + pad && Math.hypot(x + 50, z + 95) > 8 + pad && !(z < 0 && Math.abs(x) < 9 + pad)
    scatterField(poses, r3, F.snags[tier] ?? 16, ['snag_a', 'snag_b', 'snag_c'], at, clearOf(0), groundAt)
    scatterField(poses, r3, F.fences[tier] ?? 10, ['fence'], () => [(r3() - 0.5) * 220, -64 - r3() * 70], clearOf(2), groundAt)
    for (const [x, z, yaw, k] of F.ruins) poses.push([k ? 'ruin_b' : 'ruin_a', fieldPose(x, groundAt(x, z) - 0.2, z, yaw)])
    void placeField(group, poses, { tint: F.tint, alive: () => !t.gone, castShadow: tier === 'high' || tier === 'ultra' }).then((ms) => { for (const m of ms) t.track(m) })
  }

  const P2 = THORN.palisade
  const walk: Walkable = { ground: groundAt, boxes, ladders: [], minX: -110, maxX: 110, minZ: -150, maxZ: P2.z - 0.5 }
  const rep = (m: number): [number, number] => [m, m] // UVs are already in metres / tile: 1 = the tile size in THORN.tile
  return {
    group, walk, torches, ground: groundAt,
    gate: { x: 0, z: -P2.z, half: P2.gateHalf },
    start: { x: 0, z: -52, yaw: 0 },
    deadSpawn: { x: [-14, 14], z: [-68, -84] },
    wetMats: [mats.ground, mats.cobble, mats.plaster, mats.timber, mats.thatch, mats.stone, mats.slate, mats.wood, mats.bark, mats.post],
    texSlots: [
      { set: 'mud', mats: [mats.ground], repeat: rep(1) },
      ...(SURFACE_TIERS[tier]?.blend ? [{ set: 'leafmud' as const, mats: [mats.ground], repeat: rep(0.8), second: true }] : []),
      { set: 'cobble', mats: [mats.cobble], repeat: rep(1) },
      { set: 'plaster', mats: [mats.plaster], repeat: rep(1) },
      { set: 'timber', mats: [mats.timber, mats.post], repeat: rep(1), turn: 1 },
      { set: 'thatch', mats: [mats.thatch], repeat: rep(1) },
      { set: 'stone', mats: [mats.stone], repeat: rep(1) },
      { set: 'stone', mats: [mats.slate], repeat: rep(0.6) },
      { set: 'wood', mats: [mats.wood], repeat: rep(1), turn: 1 },
      { set: 'bark', mats: [mats.bark], repeat: rep(1), turn: 1 },
      { set: 'snow', mats: [mats.snow], repeat: rep(1) },
    ] as TexSlot[],
    fires,
    barrels: { spots, standIns, wood: barrelMat, iron: mats.iron },
    props: [],
    lodDist: [14, 40, 60],
    mergeReport: null,
    update(dt, time, camera) {
      WIND.uWindT.value = time * THORN.wind.speed
      fires.update(dt, camera)
      for (const p of this.props) p.update(dt, p.object.position.distanceTo(camera), this.lodDist)
      for (const tc of torches) {
        const f = tc.src.f
        tc.flame.scale.set((0.38 + 0.1 * f) * tc.size, (0.5 + 0.25 * f) * tc.size, 1)
      }
    },
  }
}

// ---------------- builders ----------------

/** A torch on a post (the flame and light are added by the caller). */
function torchPost(k: Kit, mats: Mats, x: number, z: number): void {
  const y = groundAt(x, z)
  k.add(mats.post, plain(metreUV(new THREE.CylinderGeometry(0.06, 0.08, 2.3, 7).translate(0, 1.15, 0), 1), 0.8), at(x, y, z))
  k.add(mats.iron, new THREE.CylinderGeometry(0.09, 0.05, 0.22, 7).translate(0, 2.3, 0), at(x, y, z))
}

/** A gabled roof (ridge along local x) over a w x d footprint with walls `h` high, and its two gable ends. */
function gable(k: Kit, mats: Mats, x: number, z: number, w: number, d: number, h: number, over: number, rot: number, roof: 'thatch' | 'slate' | 'wood', soot: number, gableMat: 'plaster' | 'stone' | 'wood' = 'plaster'): void {
  const pitch = roof === 'thatch' ? 0.9 : 0.7
  const rise = (d / 2) * Math.tan(pitch), s = d / 2 + over, len = s / Math.cos(pitch)
  const th = roof === 'thatch' ? 0.38 : 0.16
  const base = at(x, groundAt(x, z), z, rot)
  const rmat = roof === 'thatch' ? mats.thatch : roof === 'slate' ? mats.slate : mats.wood
  for (const sd of [-1, 1]) {
    const g = box(w + over * 2, th, len, roof === 'thatch' ? THORN.tile.thatch : THORN.tile.wood)
    g.translate(0, -th / 2, 0)
    // darker at the eaves (soot, damp) and along the ridge
    shade(g, (_x, _y, zz) => { const e = smooth(-len / 2, len / 2, zz * sd); return 0.5 + 0.35 * (1 - Math.abs(e - 0.45) * 1.6) * soot + 0.1 })
    const m = at(0, h + rise - (s * Math.tan(pitch)) / 2, sd * s / 2, 0, sd * pitch)
    k.add(rmat, g, new THREE.Matrix4().multiplyMatrices(base, m))
  }
  if (roof === 'thatch') k.add(mats.thatch, plain(metreUV(new THREE.CylinderGeometry(0.28, 0.28, w + over * 2, 8).rotateZ(Math.PI / 2), 1), 0.45), new THREE.Matrix4().multiplyMatrices(base, at(0, h + rise + 0.05, 0)))
  const sh = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, rise)])
  for (const sd of [-1, 1]) {
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: false })
    g.translate(0, 0, -0.11); g.rotateY(Math.PI / 2)
    metreUV(g, gableMat === 'stone' ? THORN.tile.stone : THORN.tile.plaster)
    shade(g, (_x, y) => { const v = (gableMat === 'stone' ? 0.75 : 0.85) * (1 - 0.3 * smooth(rise * 0.4, rise, y)); return [v, v * 0.97, v * 0.93] })
    k.add(gableMat === 'stone' ? mats.stone : gableMat === 'wood' ? mats.wood : mats.plaster, g, new THREE.Matrix4().multiplyMatrices(base, at(sd * (w / 2 - 0.08), h, 0)))
  }
}

/** One timber-frame house: plinth, plastered walls with an oak frame, door, shutters, thatched roof. */
function house(k: Kit, mats: Mats, x: number, z: number, w: number, d: number, q: number, r: () => number, solid: (cx: number, cz: number, hw: number, hd: number, top: number) => void): void {
  const rot = q * Math.PI / 2 + (r() - 0.5) * 0.05
  const h = 2.7 + r() * 0.6
  const y0 = groundAt(x, z)
  const base = at(x, y0, z, rot)
  const put = (mat: THREE.Material, g: THREE.BufferGeometry, lx: number, ly: number, lz: number, ry = 0, rz = 0) => k.add(mat, g, new THREE.Matrix4().multiplyMatrices(base, at(lx, ly, lz, ry, 0, rz)))
  // weathering tint per house: limewash from fresh to grubby, a touch warm or cool
  const lw = 0.72 + r() * 0.35
  const tint: Rgb = [lw * (1 + (r() - 0.5) * 0.06), lw, lw * (0.94 + r() * 0.08)]
  put(mats.stone, shade(box(w + 0.25, 0.55, d + 0.25, THORN.tile.stone * 0.5, 2), grime([0.72, 0.7, 0.66], 0.4, 0.55, 1)), 0, -0.25, 0)
  put(mats.plaster, shade(box(w, h, d, THORN.tile.plaster, 5), grime(tint, 1.1, h, 0.7)), 0, 0.2, 0)
  // the frame: corner posts, sill, rail and wall plate, studs and braces on every face, standing proud of the daub
  const beam = 0.2, out = 0.05
  const tw: Rgb = mul([0.85, 0.8, 0.75], 0.7 + r() * 0.4)
  const timber = (g: THREE.BufferGeometry) => shade(g, grime(tw, 0.9, h, 0.75))
  for (const [fw, fd, ry] of [[w, d, 0], [w, d, Math.PI], [d, w, Math.PI / 2], [d, w, -Math.PI / 2]] as [number, number, number][]) {
    const fz = fd / 2 + out
    const face = (g: THREE.BufferGeometry, lx: number, ly: number, rz = 0) => {
      const m = new THREE.Matrix4().multiplyMatrices(base, new THREE.Matrix4().multiplyMatrices(at(0, 0, 0, ry), at(lx, ly, fz, 0, 0, rz)))
      k.add(mats.timber, g, m)
    }
    face(timber(box(fw + 0.1, beam, beam, THORN.tile.timber)), 0, 0.25)
    face(timber(box(fw + 0.1, beam, beam, THORN.tile.timber)), 0, h + 0.05)
    face(timber(box(fw, beam * 0.8, beam * 0.8, THORN.tile.timber)), 0, 1.45)
    for (const sx of [-1, 1]) face(timber(box(beam * 1.1, h, beam * 1.1, THORN.tile.timber)), sx * (fw / 2 - 0.05), 0.2)
    const studs = Math.max(1, Math.round(fw / 1.25))
    for (let i = 1; i < studs; i++) { const sx = -fw / 2 + (i / studs) * fw; if (fw > 6 && Math.abs(sx) < 0.8) continue; face(timber(box(beam * 0.75, h - 0.1, beam * 0.75, THORN.tile.timber)), sx, 0.3) }
    // braces from the corner posts toward the rail
    const bl = Math.hypot(1.2, 1.2)
    for (const sx of [-1, 1]) { const g = box(beam * 0.7, bl, beam * 0.7, THORN.tile.timber); g.translate(0, -bl / 2, 0); face(timber(g), sx * (fw / 2 - 0.15), 1.45, sx * Math.PI / 4) }
  }
  // door on the front (+z) face, shuttered windows on the front and back
  const dx = (r() - 0.5) * (w - 3)
  put(mats.wood, plain(box(1.05, 2.0, 0.1, THORN.tile.wood), 0.5 + r() * 0.2), dx, 0.25, d / 2 + 0.1)
  put(mats.dark, box(1.2, 0.08, 0.3, 1), dx, 0.2, d / 2 + 0.15)
  for (const wx of [-w / 2 + 1.2, w / 2 - 1.2]) {
    if (Math.abs(wx - dx) < 1.4) continue
    put(mats.dark, box(0.7, 0.6, 0.06, 1), wx, 1.65, d / 2 + 0.04)
    put(mats.wood, plain(box(0.36, 0.62, 0.05, THORN.tile.wood), 0.55), wx - 0.55, 1.64, d / 2 + 0.12, 0.3)
  }
  put(mats.dark, box(0.7, 0.6, 0.06, 1), (r() - 0.5) * (w - 2.5), 1.65, -d / 2 - 0.04)
  gableAt(k, mats, base, w, d, h + 0.2)
  const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot))
  solid(x, z, (w * c + d * s) / 2 + 0.15, (w * s + d * c) / 2 + 0.15, 99)
}

/** gable() with an explicit transform (houses are rotated about their own centre). */
function gableAt(k: Kit, mats: Mats, base: THREE.Matrix4, w: number, d: number, h: number): void {
  const over = 0.55, pitch = 0.9, rise = (d / 2) * Math.tan(pitch), s = d / 2 + over, len = s / Math.cos(pitch), th = 0.38
  for (const sd of [-1, 1]) {
    const g = box(w + over * 2, th, len, THORN.tile.thatch)
    g.translate(0, -th / 2, 0)
    shade(g, (_x, _y, zz) => { const e = smooth(-len / 2, len / 2, zz * sd); return 0.45 + 0.4 * (1 - Math.abs(e - 0.45) * 1.6) * 0.85 + 0.1 })
    k.add(mats.thatch, g, new THREE.Matrix4().multiplyMatrices(base, at(0, h + rise - (s * Math.tan(pitch)) / 2, sd * s / 2, 0, sd * pitch)))
  }
  k.add(mats.thatch, plain(metreUV(new THREE.CylinderGeometry(0.28, 0.28, w + over * 2, 8).rotateZ(Math.PI / 2), 1), 0.45), new THREE.Matrix4().multiplyMatrices(base, at(0, h + rise + 0.05, 0)))
  const sh = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, rise)])
  for (const sd of [-1, 1]) {
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: false })
    g.translate(0, 0, -0.11); g.rotateY(Math.PI / 2)
    metreUV(g, THORN.tile.plaster)
    shade(g, (_x, y) => { const v = 0.85 * (1 - 0.35 * smooth(rise * 0.4, rise, y)); return [v, v * 0.97, v * 0.93] })
    k.add(mats.plaster, g, new THREE.Matrix4().multiplyMatrices(base, at(sd * (w / 2 - 0.08), h, 0)))
  }
}

/** A bare winter tree: tapered trunk, two orders of branches, merged into one geometry. */
function bareTree(r: () => number, tier: string): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const radial = tier === 'low' ? 4 : 5
  const limb = (from: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, depth: number) => {
    const g = new THREE.CylinderGeometry(rad * 0.55, rad, len, radial, 1, true)
    g.translate(0, len / 2, 0)
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize())
    g.applyQuaternion(q); g.translate(from.x, from.y, from.z)
    parts.push(g)
    if (depth >= 2 || rad < 0.03) return
    const kids = depth === 0 ? 5 + Math.floor(r() * 3) : 2 + Math.floor(r() * 2)
    for (let i = 0; i < kids; i++) {
      const f = depth === 0 ? 0.45 + (i / kids) * 0.5 : 0.4 + r() * 0.5
      const p = from.clone().addScaledVector(dir.clone().normalize(), len * f)
      const a = r() * Math.PI * 2, up = depth === 0 ? 0.35 + r() * 0.5 : 0.2 + r() * 0.7
      const nd = new THREE.Vector3(Math.cos(a), up, Math.sin(a)).normalize().lerp(dir.clone().normalize(), 0.25).normalize()
      limb(p, nd, len * (depth === 0 ? 0.45 + r() * 0.2 : 0.5 + r() * 0.25), rad * (depth === 0 ? 0.42 : 0.5), depth + 1)
    }
  }
  limb(new THREE.Vector3(0, 0, 0), new THREE.Vector3((r() - 0.5) * 0.15, 1, (r() - 0.5) * 0.15), 5.5 + r() * 3, 0.24 + r() * 0.08, 0)
  const g = mergeGeometries(parts.map((p) => p.index ? p.toNonIndexed() : p), false)!
  for (const p of parts) p.dispose()
  metreUV(g, THORN.tile.bark)
  shade(g, (_x, y) => 0.5 + 0.35 * smooth(0, 2, y) - 0.1 * smooth(4, 9, y))
  return g
}

/** A dark fir: four stacked cones. */
function firTree(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.12, 0.18, 2, 5).translate(0, 1, 0)]
  for (let i = 0; i < 4; i++) parts.push(new THREE.ConeGeometry(2.4 - i * 0.5, 3.2 - i * 0.4, 8, 1, true).translate(0, 2.4 + i * 1.6, 0))
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()), false)!
  for (const p of parts) p.dispose()
  metreUV(g, 2)
  shade(g, (_x, y) => 0.55 + 0.45 * smooth(1, 8, y))
  return g
}

/** A hedge clump: a lumpy squashed ball. */
/** detail 1 (80 tris) on High/Ultra, 0 (20 tris) on phones. */
function hedgeBlob(r: () => number, detail = 1): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.9, detail)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) { const k = 0.8 + r() * 0.4; p.setXYZ(i, p.getX(i) * k, Math.max(-0.1, p.getY(i)) * k + 0.4, p.getZ(i) * k) }
  g.computeVertexNormals()
  metreUV(g, 1.5)
  shade(g, (_x, y) => 0.35 + 0.55 * smooth(0, 1.2, y))
  return g
}

/** Three crossed vertical cards (grass, reeds): width, height, vertex colour by height (0..1). */
function cards(w: number, h: number, col: (x: number, y01: number) => Rgb): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < 3; i++) { const g = new THREE.PlaneGeometry(w, h, 1, 2); g.translate(0, h / 2, 0); g.rotateY(i * Math.PI / 3); parts.push(g) }
  const g = mergeGeometries(parts, false)!
  for (const p of parts) p.dispose()
  shade(g, (x, y) => col(x, y / h))
  return g
}

/** Blades on a transparent card (alpha map): `tall` 0..1 makes long reeds or short tufts. */
function bladeTexture(t: Tracker, r: () => number, tall: number): THREE.CanvasTexture {
  return paintTexture(t, 128, (g, s) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, s, s)
    g.strokeStyle = '#fff'; g.lineCap = 'round'
    for (let i = 0; i < 26; i++) {
      const x = s * (0.1 + r() * 0.8), top = s * (1 - tall * (0.55 + r() * 0.45)), bend = (r() - 0.5) * s * 0.3
      g.lineWidth = 1.5 + r() * 2.5
      g.beginPath(); g.moveTo(x, s); g.quadraticCurveTo(x + bend * 0.3, (s + top) / 2, x + bend, top); g.stroke()
    }
  }, 1, false)
}

/** Wind sway for instanced cards and trees: the top moves, the root stays (vertex shader, no CPU work). */
function sway(mat: THREE.Material, _mats: Mats): void {
  if (mat.userData.sway) return
  mat.userData.sway = true
  const prev = mat.onBeforeCompile
  mat.onBeforeCompile = (s, r) => {
    prev.call(mat, s, r)
    s.uniforms.uWindT = WIND.uWindT
    s.uniforms.uWindAmp = WIND.uWindAmp
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWindT, uWindAmp;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec3 ip = vec3(0.0);
          #ifdef USE_INSTANCING
            ip = instanceMatrix[3].xyz;
          #endif
          float ph = uWindT * 1.3 + ip.x * 0.21 + ip.z * 0.17;
          float w = sin(ph) * 0.6 + sin(ph * 2.3 + 1.7) * 0.3 + sin(ph * 5.1) * 0.1;
          float k = uWindAmp * transformed.y * transformed.y * 0.35;
          transformed.x += w * k;
          transformed.z += cos(ph * 0.8) * k * 0.5;
        }`)
  }
  const key = mat.customProgramCacheKey.bind(mat)
  mat.customProgramCacheKey = () => key() + '|sway'
}
