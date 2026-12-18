// The Fogline map: one long straight trench running left-right (along x), safe supply ground behind
// it (+z), no-man's-land in front (-z) fading into fog. Everything is built in code from a few
// generated textures (tools/textures.py), with repeated pieces drawn as instances (one draw call each)
// and static pieces merged by material.
import * as THREE from 'three'
import { buildField, placeField } from './field.ts'
import { buildWire, wireMaterial } from './wire.ts'
import { tileMesh } from '../engine/tiles.ts'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Walkable, Box, Ladder } from '../engine/collide.ts'

/** Trench layout (metres). The player looks toward -z (no-man's-land) at yaw 0. */
import { NET, netRects, netWalls, netGraph, inNet, type Rect, type NavNode } from './rules/trenchnet.ts'
import { DUGOUT, dugoutFloor, stairCut } from './rules/dugout.ts'
import { RUIN, ruinFlat } from './rules/ruin.ts'
import { placeScans, scanPose } from '../engine/scanprops.ts'

export const T = {
  x0: -100, x1: 100, // a 200 m stretch of the line
  front: -1.0, // front wall (enemy side)
  back: 1.0, // back wall
  floor: -1.75,
  duck: -1.66, // top of the duckboards
  step: -0.98, // fire step top (eye ends ~20 cm above the sandbags)
  stepEdge: -0.45, // back edge of the fire step
  parapet: 0.42, // top of the front sandbags
  ladders: [-85, -45, -15, 15, 45, 85],
  over: [-62, -21, 24, 66], // ladders up the front wall, over the top (lined up with the wire lanes and duckboard tracks)
  dugouts: [-70, -30, 0, 30, 70],
  wire: [-7, -13, -22], // barbed wire lines (z)
  spawnZ: -95, // zombies appear in the fog this far out
  german: -150, // the enemy's front line, far across no-man's-land
}

// ---------------------------------------------------------------- ground shape
/** Tim: how torn up the ground is. `moreCraters` added shell holes; `churn` the roughness of no-man's-land beyond
 *  the wire (m); `swell` broad rises far out past where the dead come from and well behind the lines (m). */
export const GROUND_SHAPE = { moreCraters: 170, churn: 0.45, swell: { front: 7, back: 5 } }
/** Tim: how many photo-scanned pieces (Poly Haven, CC0): stumps and fallen trunks out in the field; crates, boxes,
 *  drums and buckets behind the line. */
export const SCAN_DRESS = { stumps: 4, trunks: 0, crates: 3, boxes: 8, drums: 4, buckets: 6 }

interface Crater { x: number; z: number; r: number; d: number }
const craters: Crater[] = []
const cell = new Map<string, Crater[]>()
{
  const r = mulberry(91)
  for (let i = 0; i < 140; i++) {
    const z = -5 - Math.pow(r(), 0.8) * 125
    const c = { x: -80 + r() * 160, z, r: 1.6 + r() * (z < -15 ? 4.5 : 2), d: 0.4 + r() * 1.0 }
    craters.push(c)
  }
  // the wider, deeper field (the original 140 above are kept exactly where they were)
  for (let i = 0; i < 90; i++) {
    const x = -130 + r() * 260, z = -5 - r() * 150
    if (Math.abs(x) < 80 && z > -130) continue
    craters.push({ x, z, r: 1.6 + r() * 4.5, d: 0.4 + r() * 1.0 })
  }
  // a couple behind the lines too (shelling), small
  for (let i = 0; i < 10; i++) craters.push({ x: -90 + r() * 180, z: 6 + r() * 30, r: 1.2 + r() * 1.5, d: 0.3 + r() * 0.4 })
  // more uneven (the earlier ones above stay exactly where they were): fresh shell holes all across the field,
  // small ones pocking the ground between the big ones, some overlapping
  const r2 = mulberry(277)
  for (let i = 0; i < GROUND_SHAPE.moreCraters; i++) {
    const z = -8 - Math.pow(r2(), 0.9) * 150, x = -140 + r2() * 280
    craters.push({ x, z, r: 0.9 + r2() * (r2() < 0.25 ? 4 : 1.8), d: 0.25 + r2() * 0.8 })
  }
  for (const c of craters) {
    const k = Math.ceil(c.r * 1.5 / 8)
    const cx = Math.floor(c.x / 8), cz = Math.floor(c.z / 8)
    for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) {
      const key = `${cx + i},${cz + j}`
      let l = cell.get(key)
      if (!l) cell.set(key, (l = []))
      l.push(c)
    }
  }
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

function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return s - Math.floor(s)
}
function vnoise(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz)
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

/** Height of the open ground (outside the trench cut); levelled inside the ruined farm (Step 25). */
export function outsideHeight(x: number, z: number): number {
  const f = ruinFlat(x, z)
  if (f <= 0) return rawHeight(x, z)
  ruinY ??= rawHeight((RUIN.x0 + RUIN.x1) / 2, (RUIN.z0 + RUIN.z1) / 2) + 0.05
  return f >= 1 ? ruinY : rawHeight(x, z) * (1 - f) + ruinY * f
}
let ruinY: number | undefined

function rawHeight(x: number, z: number): number {
  // spoil heaped along both lips of the trench; the lip itself is kept level with the wall tops
  const dz = z < 0 ? T.front - z : z - T.back
  const away = THREE.MathUtils.smoothstep(dz, 0.2, 2.5)
  let y = ((vnoise(x * 0.08, z * 0.08) - 0.5) * 0.7 + (vnoise(x * 0.3, z * 0.3) - 0.5) * 0.15) * away
  y += 0.3 * Math.exp(-(((dz - 2.4) / 1.2) ** 2))
  // churned beyond the wire: lumps and ruts at a few metres
  const G = GROUND_SHAPE
  if (z < -12) y += ((vnoise(x * 0.45 + 3.1, z * 0.45 + 1.7) - 0.5) * 0.7 + (vnoise(x * 0.17, z * 0.17 + 9.2) - 0.5)) * G.churn * THREE.MathUtils.smoothstep(-z, 12, 26)
  // broad swells far out (past where the dead come from) and well behind the lines: a land that rises and falls
  y += (vnoise(x * 0.018 + 4.4, z * 0.018 + 0.6) - 0.35) * G.swell.front * THREE.MathUtils.smoothstep(-z, 100, 165)
  if (z > 0) y += (vnoise(x * 0.02 + 7.7, z * 0.02 + 2.2) - 0.35) * G.swell.back * THREE.MathUtils.smoothstep(z, 60, 120)
  // flatter behind the lines
  if (z > 0) y *= 0.6
  const l = cell.get(`${Math.floor(x / 8)},${Math.floor(z / 8)}`)
  if (l) for (const c of l) {
    const d = Math.hypot(x - c.x, z - c.z) / c.r
    if (d < 1) y -= c.d * (1 - d * d)
    else if (d < 1.6) y += c.d * 0.28 * Math.exp(-(((d - 1.08) / 0.18) ** 2))
  }
  return y
}

/** The trenches behind the fire trench (rules/trenchnet.ts, Step 23): the communication trench and support line. */
export const NET_RECTS: Rect[] = netRects()
export const NET_GRAPH: NavNode[] = netGraph()

/** Ground height anywhere (inside the trench: floor, duckboards or fire step; the trenches behind: duckboards). */
export function groundAt(x: number, z: number): number {
  if (x > T.x0 && x < T.x1 && z > T.front && z < T.back) {
    if (z < T.stepEdge) return T.step
    if (z > -0.32 && z < 0.78) return T.duck
    return T.floor
  }
  if (z >= T.back && inNet(NET_RECTS, x, z)) return NET.floor
  if (z > NET.support.z) { const d = dugoutFloor(x, z); if (d !== null) return d } // the HQ dugout (Step 24)
  return outsideHeight(x, z)
}

/** Is this point down inside a trench (the fire trench or the ones behind it)? */
export function inTrench(x: number, z: number): boolean {
  return (x > T.x0 && x < T.x1 && z > T.front && z < T.back) || (z >= T.back && (inNet(NET_RECTS, x, z) || dugoutFloor(x, z) !== null))
}

/** Openings in the fire trench's back wall where the trenches behind join it ([x0, x1]). */
export const BACK_GAPS: [number, number][] = NET_RECTS.filter((r) => r.z0 < T.back).map((r) => [r.x0, r.x1])
const inGap = (x: number, pad = 0) => BACK_GAPS.some(([a, b]) => x > a - pad && x < b + pad)
/** Keep things off the trenches behind (supply crates, tents...): true if a box round (x, z) of half-size r touches one. */
const onNet = (x: number, z: number, r: number) => NET_RECTS.some((q) => x + r > q.x0 && x - r < q.x1 && z + r > q.z0 && z - r < q.z1)

// ---------------------------------------------------------------- materials
function tex(url: string, rep: [number, number], srgb = true, rot = 0): THREE.Texture {
  const t = new THREE.TextureLoader().load(url)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(...rep)
  t.rotation = rot
  t.anisotropy = 4
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  return t
}

function mats() {
  // Photo textures from Poly Haven (CC0): weathered_planks (2 m, boards turned to lie flat), brown_mud_02,
  // bark_brown_02. The older code-made textures (tools/textures.py) are kept for burlap and the plain wood.
  const planks = new THREE.MeshStandardMaterial({ map: tex('./textures/ph_planks_col.jpg', [0.5, 0.5], true, Math.PI / 2), normalMap: tex('./textures/ph_planks_nor.jpg', [0.5, 0.5], false, Math.PI / 2), roughness: 0.92, color: 0xc8beb0 })
  const burlap = new THREE.MeshStandardMaterial({ map: tex('./textures/burlap_col.jpg', [1, 1]), normalMap: tex('./textures/burlap_nor.jpg', [1, 1], false), roughness: 1, color: 0xa89a80, envMapIntensity: 0.5, vertexColors: true })
  const mud = new THREE.MeshStandardMaterial({
    map: tex('./textures/ph_mud_col.jpg', [2, 2]),
    normalMap: tex('./textures/ph_mud_nor.jpg', [2, 2], false),
    roughness: 0.95,
    vertexColors: true,
    envMapIntensity: 0.35,
  })
  mud.normalScale.set(1.2, 1.2)
  const bark = new THREE.MeshStandardMaterial({ map: tex('./textures/ph_bark_col.jpg', [1, 1]), normalMap: tex('./textures/ph_bark_nor.jpg', [1, 1], false), roughness: 0.95, color: 0x9a9690 })
  const wood = new THREE.MeshStandardMaterial({ map: tex('./textures/planks_col.jpg', [1, 1]), roughness: 0.9, color: 0xb8a890 })
  const water = new THREE.MeshStandardMaterial({ color: 0x1d1c18, roughness: 0.04, metalness: 0.0, envMapIntensity: 1.6 })
  // crater pools: murky silt-brown water. Seen from straight above the mirror sky is black, so the silty bottom
  // (the mud photo, dimmed) shows through; a hint of the mud's relief breaks up the reflection like ripples.
  const pool = new THREE.MeshStandardMaterial({ map: mud.map, normalMap: mud.normalMap, color: 0xb8a688, roughness: 0.16, metalness: 0, envMapIntensity: 1.6 })
  pool.normalScale.set(0.12, 0.12)
  const iron = new THREE.MeshStandardMaterial({ color: 0x3a342e, roughness: 0.75, metalness: 0.4 })
  const dark = new THREE.MeshBasicMaterial({ color: 0x050403 })
  const canvas = new THREE.MeshStandardMaterial({ color: 0x4e4a3a, roughness: 0.95, side: THREE.DoubleSide })
  return { planks, burlap, mud, bark, wood, water, pool, iron, dark, canvas }
}

// ---------------------------------------------------------------- geometry helpers
/** UVs in metres (world-scale texture mapping) on a box's faces, for tiling textures. */
export function worldUV(g: THREE.BufferGeometry, scale = 1): THREE.BufferGeometry {
  g = g.index ? g.toNonIndexed() : g
  const p = g.getAttribute('position') as THREE.BufferAttribute
  const n = g.getAttribute('normal') as THREE.BufferAttribute
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i))
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    let u, v
    if (ay > 0.7) { u = x; v = z } else if (ax > 0.7) { u = z; v = y } else { u = x; v = y }
    uv[i * 2] = u * scale
    uv[i * 2 + 1] = v * scale
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}

export function boxAt(w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, scale = 1): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d)
  if (ry) g.rotateY(ry)
  g.translate(x, y, z)
  return worldUV(g, scale)
}

/** A plump sandbag: a subdivided box pushed out in the middle, squashed, with one end tied off.
 *  Vertex colours darken the damp underside and the gathered ends so it reads as a filled sack. */
export function sandbagGeometry(): THREE.BufferGeometry {
  // 4 lengthwise segments (80 triangles): 5 looked the same from the fire step and cost 20k more on phones (Step 21)
  // graphics pass (GRAPHICS_PLAN.md): weld the box's faces so the normals run smooth over the edges (a round,
  // soft sack instead of a faceted block, same 80 triangles)
  const box = new THREE.BoxGeometry(0.62, 0.16, 0.34, 4, 2, 2)
  box.deleteAttribute('normal'); box.deleteAttribute('uv')
  const g = mergeVertices(box, 1e-4)
  const p = g.getAttribute('position') as THREE.BufferAttribute
  const col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const bx = 1 - (x / 0.31) ** 2, bz = 1 - (z / 0.17) ** 2
    const puff = Math.max(0, bx) * Math.max(0, bz)
    let ny = y * (0.7 + 0.5 * puff)
    if (y < 0) ny *= 0.8 // flat bottom: the bag sits on the one below
    // pinch top and bottom edges in so the bag reads round, not boxy
    const edge = Math.abs(y) > 0.07 ? 0.86 : 1.04
    let nx = x * (1 - 0.08 * (1 - bz)) * (Math.abs(x) > 0.3 ? edge : 1)
    let nz = z * (1 - 0.12 * (1 - bx)) * edge
    // tied end (+x): gathered into a short neck
    if (x > 0.28) { nz *= 0.55; ny *= 0.6; nx += 0.015 }
    p.setXYZ(i, nx, ny, nz)
    const damp = 0.72 + 0.28 * Math.min(1, Math.max(0, (y + 0.08) / 0.16))
    const seam = Math.abs(x) > 0.27 ? 0.82 : 1
    const v = damp * seam
    col[i * 3] = v; col[i * 3 + 1] = v * 0.97; col[i * 3 + 2] = v * 0.94
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.computeVertexNormals()
  return worldUV(g, 4)
}

/** Far-away sandbag: a plain squashed box (12 triangles), same size and colour attribute. */
/** The plain box drawn for distant bags. `hide` leaves out faces that can't be seen in a wall of bags: 'bottom'
 *  (it sits on the bag below or the mud: 10 triangles, not 12), or 'ends' (also the short ends, which touch the
 *  next bag: top and the two long sides, 6 triangles, for bags deep in the fog). */
export function sandbagFarGeometry(hide: 'none' | 'bottom' | 'ends' = 'none'): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(0.6, 0.13, 0.3)
  const n = g.getAttribute('position').count
  const col = new Float32Array(n * 3).fill(0.85)
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  if (hide !== 'none') {
    // BoxGeometry's faces come in the order +x, -x, +y, -y, +z, -z, two triangles each
    const keep = hide === 'bottom' ? [0, 1, 2, 4, 5] : [2, 4, 5]
    const idx = g.getIndex()!.array
    g.setIndex(keep.flatMap((f) => Array.from(idx.slice(f * 6, f * 6 + 6))))
    g.clearGroups()
  }
  return worldUV(g, 4)
}

// ---------------------------------------------------------------- building
export interface MapBuild {
  dressRear(): void
  walk: Walkable
  /** Static meshes the shooter's bullets should hit (walls, sandbags, ground). */
  solids: THREE.Object3D[]
  /** Positions of the lanterns (for glow sprites / light). */
  lanterns: THREE.Vector3[]
  /** Barbed-wire segments (for slowing zombies): z line, and gaps where there's no wire. */
  wire: { z: number; gaps: [number, number][] }[]
  /** The trenches behind the fire trench (Step 23). */
  net: { rects: Rect[]; graph: NavNode[] }
  /** Shared materials for things built later on the line (barricades...). */
  mats: { burlap: THREE.MeshStandardMaterial; planks: THREE.MeshStandardMaterial; wood: THREE.MeshStandardMaterial; canvas: THREE.MeshStandardMaterial; iron: THREE.MeshStandardMaterial; mud: THREE.MeshStandardMaterial }
}

export function buildMap(scene: THREE.Scene): MapBuild {
  const M = mats()
  const solids: THREE.Object3D[] = []
  const boxes: Box[] = []
  const ladders: Ladder[] = []
  const lanterns: THREE.Vector3[] = []
  const add = (geos: THREE.BufferGeometry[], mat: THREE.Material, name: string, shadow = true, solid = true) => {
    if (!geos.length) return null
    const g = mergeGeometries(geos.map((x) => (x.index ? x.toNonIndexed() : x)), false)!
    const m = new THREE.Mesh(g, mat)
    m.name = name
    m.castShadow = shadow
    m.receiveShadow = true
    scene.add(m)
    if (solid) solids.push(m)
    return m
  }
  const rnd = mulberry(5)

  // ---------- open ground (front strip and back strip), vertex rows packed close near the trench
  // near: 1 m columns round the trench; far (coarse = true): 3 m columns, for the field out past 90 m in the fog
  // `cut`: trenches to leave holes for (their edges become grid lines, so the holes are clean-edged)
  const groundGeo = (zFrom: number, zTo: number, coarse = false, drop = 0, cut: Rect[] = []): THREE.BufferGeometry => {
    let xs: number[] = []
    if (coarse) for (let x = -200; x <= 200; x += Math.abs(x) < 130 ? 3 : 6) xs.push(x)
    else for (let x = -200; x <= 200; x += Math.abs(x) < 60 ? 1 : Math.abs(x) < 115 ? 1.5 : 4) xs.push(x)
    let zs: number[] = []
    const dir = Math.sign(zTo - zFrom)
    let z = zFrom, step = coarse ? 3 : 0.35
    while ((zTo - z) * dir > 0) { zs.push(z); z += step * dir; step = Math.min(Math.abs(z) > 165 ? 8 : 3, step * 1.045) }
    zs.push(zTo)
    if (cut.length) {
      const lo = Math.min(zFrom, zTo), hi = Math.max(zFrom, zTo)
      const tidy = (a: number[], d: number) => [...new Set(a.map((v) => Math.round(v * 1000) / 1000))].sort((p, q) => (p - q) * d)
      xs = tidy([...xs, ...cut.flatMap((r) => [r.x0, r.x1])], 1)
      zs = tidy([...zs, ...cut.flatMap((r) => [r.z0, r.z1]).filter((v) => v > lo && v < hi)], dir)
    }
    const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = []
    for (let j = 0; j < zs.length; j++) for (let i = 0; i < xs.length; i++) {
      const x = xs[i], zz = zs[j]
      // edge row sits exactly on the trench lip
      const y = outsideHeight(x, zz) - drop
      pos.push(x, y, zz)
      uv.push(x / 3, zz / 3)
      // darker and wetter in hollows
      const wet = THREE.MathUtils.clamp(-y * 0.8, 0, 0.6)
      const g = 0.7 - wet * 0.45 + (vnoise(x * 0.2, zz * 0.2) - 0.5) * 0.25
      col.push(g, g * 0.98, g * 0.95)
    }
    const W = xs.length
    for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < W - 1; i++) {
      if (cut.length && inNet(cut, (xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2)) continue // a trench here
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1
      if (dir < 0) idx.push(a, b, c, b, d, c)
      else idx.push(a, c, b, b, c, d)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    return g
  }
  // the far pieces start 2 m inside the near ones and sit 4 cm lower, so the seam never opens a crack
  const front = new THREE.Mesh(groundGeo(T.front, -90), M.mud)
  const frontFar = new THREE.Mesh(groundGeo(-88, -230, true, 0.04), M.mud)
  // (the near piece reaches just past the support trench, so it can hold that trench's hole)
  const back = new THREE.Mesh(groundGeo(T.back, 44, false, 0, [...NET_RECTS, stairCut()]), M.mud)
  const backFar = new THREE.Mesh(groundGeo(42, 160, true, 0.04), M.mud)
  // the two near pieces (fine grid, most of the ground's triangles) are cut into 70 m strips across the line so the
  // camera skips the ground off to the sides; the triangles are the same, only drawn in pieces (strips, not
  // squares: the view mostly runs out across the field, and every piece is one more draw). The coarse far pieces
  // are cheap: they stay whole.
  for (const g of [front, frontFar, back, backFar]) {
    g.receiveShadow = true; g.name = 'ground'
    for (const t of g === front || g === back ? tileMesh(g, 70, 1000) : [g]) { scene.add(t); solids.push(t) }
  }
  // ground beyond the trench ends (the trench stops at x0 / x1): fill the cut with a strip
  for (const ex of [T.x0 - 15, T.x1 + 15]) {
    const g = new THREE.PlaneGeometry(30, T.back - T.front + 0.2)
    g.rotateX(-Math.PI / 2)
    g.translate(ex, outsideHeight(ex, 0) - 0.05, 0)
    const m = new THREE.Mesh(worldUV(g, 1 / 3), M.mud)
    m.receiveShadow = true
    scene.add(m)
  }
  // trench floor (mud under the duckboards)
  {
    const g = new THREE.PlaneGeometry(T.x1 - T.x0, T.back - T.stepEdge)
    g.rotateX(-Math.PI / 2)
    g.translate(0, T.floor, (T.back + T.stepEdge) / 2)
    const m = add([worldUV(g, 1 / 3)], M.mud, 'trench-floor', false)!
    const c = new Float32Array((m.geometry.getAttribute('position').count) * 3).fill(0.6)
    m.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3))
  }
  // standing water along the trench floor, seen between the duckboard slats
  {
    const g = new THREE.PlaneGeometry(T.x1 - T.x0, T.back - T.stepEdge - 0.05)
    g.rotateX(-Math.PI / 2)
    g.translate(0, T.floor + 0.035, (T.back + T.stepEdge) / 2)
    const m = new THREE.Mesh(g, M.water)
    m.receiveShadow = true
    scene.add(m)
  }

  // ---------- revetment: plank walls, fire step, posts
  const wall: THREE.BufferGeometry[] = []
  const L = T.x1 - T.x0
  const plankScale = 1 / 1.2 // texture holds 6 boards over 1.2 m
  // front wall: below the fire step (step face) and above it
  wall.push(boxAt(L, -T.step + 0.02, 0.06, 0, (T.step + 0.02) / 2, T.front - 0.03, 0, plankScale))
  wall.push(boxAt(L, T.step - T.floor, 0.06, 0, (T.step + T.floor) / 2, T.stepEdge + 0.03, 0, plankScale))
  wall.push(boxAt(L, 0.05, T.stepEdge - T.front, 0, T.step - 0.025, (T.front + T.stepEdge) / 2, 0, plankScale)) // step top
  // back wall (with an opening where the communication trench joins, Step 23)
  {
    let from = T.x0
    for (const [a, b] of [...BACK_GAPS].sort((p, q) => p[0] - q[0])) {
      wall.push(boxAt(a - from, -T.floor + 0.02, 0.06, (a + from) / 2, T.floor / 2 + 0.01, T.back + 0.03, 0, plankScale))
      from = b
    }
    wall.push(boxAt(T.x1 - from, -T.floor + 0.02, 0.06, (T.x1 + from) / 2, T.floor / 2 + 0.01, T.back + 0.03, 0, plankScale))
  }
  // end walls
  for (const ex of [T.x0, T.x1]) wall.push(boxAt(0.06, -T.floor + 0.3, T.back - T.front, ex + (ex < 0 ? -0.03 : 0.03), T.floor / 2 + 0.15, 0, 0, plankScale))
  add(wall, M.planks, 'revetment')
  // uprights holding the boards, every 2 m on both walls
  const posts: THREE.BufferGeometry[] = []
  for (let x = T.x0 + 1; x < T.x1; x += 2) {
    posts.push(boxAt(0.12, 2.1, 0.1, x, -0.75, T.front + 0.02, 0, 1))
    if (!inGap(x + 1, 0.1)) posts.push(boxAt(0.12, 2.0, 0.1, x + 1, -0.8, T.back - 0.02, 0, 1))
  }
  add(posts, M.wood, 'posts')

  // ---------- duckboards: two runners and many slats (instanced)
  {
    const runners: THREE.BufferGeometry[] = []
    for (const z of [-0.2, 0.66]) runners.push(boxAt(L, 0.06, 0.07, 0, T.duck - 0.075, z, 0, 1))
    add(runners, M.wood, 'duck-runners', false)
    const slat = worldUV(new THREE.BoxGeometry(0.09, 0.035, 1.08), 1)
    // 25 m chunks, each a LOD that drops its slats past ~32 m (deep in the trench they can't be seen anyway), so
    // looking down 200 m of trench doesn't draw thousands of slats
    const n = Math.floor(L / 0.15)
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3()
    const chunks = new Map<number, THREE.Matrix4[]>()
    for (let i = 0; i < n; i++) {
      p.set(T.x0 + 0.1 + i * 0.15 + (rnd() - 0.5) * 0.015, T.duck - 0.018 + (rnd() - 0.5) * 0.008, 0.23 + (rnd() - 0.5) * 0.03)
      q.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.03))
      s.set(1, 1, 0.95 + rnd() * 0.1)
      const k = Math.floor(p.x / 25)
      if (!chunks.has(k)) chunks.set(k, [])
      chunks.get(k)!.push(m4.compose(p, q, s).clone())
    }
    for (const [k, list] of chunks) {
      const lod = new THREE.LOD()
      lod.position.set(k * 25 + 12.5, T.duck, 0.23)
      lod.name = 'duck-slats'
      const im = new THREE.InstancedMesh(slat, M.wood, list.length)
      const off = new THREE.Matrix4().makeTranslation(-lod.position.x, -lod.position.y, -lod.position.z)
      list.forEach((m, i) => im.setMatrixAt(i, off.clone().multiply(m)))
      im.computeBoundingSphere()
      im.receiveShadow = true
      im.castShadow = false
      lod.addLevel(im, 0)
      lod.addLevel(new THREE.Object3D(), 32)
      scene.add(lod)
    }
  }

  // ---------- sandbags: parapet (front, 3 layers) and parados (back, 2 layers), instanced
  {
    const geo = sandbagGeometry()
    const mats4: THREE.Matrix4[] = []
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3()
    const lay = (zc: number, layers: number, rows: number, dirOut: number) => {
      for (let l = 0; l < layers; l++) {
        for (let r = 0; r < rows - l; r++) {
          const z = zc + dirOut * (r * 0.3 + l * 0.15)
          for (let x = T.x0 - 0.3 + (l % 2) * 0.3; x < T.x1 + 0.3; x += 0.6) {
            if (dirOut < 0 && T.over.some((o) => Math.abs(o - x) < 0.55)) continue // a gap at each front ladder
            if (dirOut > 0 && inGap(x, 0.3)) continue // and where the communication trench goes back
            const y = Math.max(0, outsideHeight(x, z) * 0.5) + 0.06 + l * 0.13
            p.set(x + (rnd() - 0.5) * 0.06, y, z + (rnd() - 0.5) * 0.05)
            q.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.2, (rnd() - 0.5) * 0.12))
            s.set(0.95 + rnd() * 0.12, 0.9 + rnd() * 0.25, 0.95 + rnd() * 0.1)
            mats4.push(m4.compose(p, q, s).clone())
          }
        }
      }
    }
    lay(T.front - 0.2, 3, 3, -1)
    lay(T.back + 0.22, 2, 3, 1)
    // the support trench (Step 23): one row of bags along each lip, none at the breach
    for (const [zc, out] of [[NET.support.z - NET.half - 0.2, -1], [NET.support.z + NET.half + 0.2, 1]] as [number, number][]) {
      for (let x = NET.support.x0 - 0.2; x < NET.support.x1 + 0.3; x += 0.6) {
        if (out > 0 && Math.abs(x - NET.breach.x) < NET.breach.w / 2 + 0.3) continue
        if (out > 0 && Math.abs(x - DUGOUT.x) < DUGOUT.stairW / 2 + 0.3) continue // the dugout stairs
        if (out < 0 && NET_RECTS.slice(0, -1).some((r) => r.z1 >= NET.support.z - NET.half - 0.1 && x > r.x0 - 0.35 && x < r.x1 + 0.35)) continue // where the comm trench comes in
        p.set(x + (rnd() - 0.5) * 0.06, Math.max(0, outsideHeight(x, zc)) + 0.06, zc)
        q.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.2, (rnd() - 0.5) * 0.12))
        s.set(0.95 + rnd() * 0.12, 0.9 + rnd() * 0.25, 0.95 + rnd() * 0.1)
        mats4.push(m4.compose(p, q, s).clone())
      }
    }
    // sandbag walls round the dugout doors and a few piles in the supply area
    for (const dx of T.dugouts) for (let l = 0; l < 4; l++) for (const side of [-1, 1]) {
      p.set(dx + side * 1.05, T.floor + 0.08 + l * 0.15, T.back - 0.25)
      q.setFromEuler(new THREE.Euler(0, Math.PI / 2 + (rnd() - 0.5) * 0.2, 0))
      s.set(1, 1, 1)
      mats4.push(m4.compose(p, q, s).clone())
    }
    for (let k = 0; k < 22; k++) {
      const cx = -90 + rnd() * 180, cz = 4 + rnd() * 18
      for (let l = 0; l < 3; l++) for (let i = 0; i < 4 - l; i++) {
        p.set(cx + (i - (3 - l) / 2) * 0.6, outsideHeight(cx, cz) + 0.08 + l * 0.14, cz)
        q.setFromEuler(new THREE.Euler(0, (rnd() - 0.5) * 0.3, 0))
        s.set(1, 1, 1)
        mats4.push(m4.compose(p, q, s).clone())
      }
      boxes.push({ minX: cx - 1.3, maxX: cx + 1.3, minZ: cz - 0.25, maxZ: cz + 0.25, top: outsideHeight(cx, cz) + 0.45 })
    }
    // split into 10 m chunks so the parts behind the camera are skipped (frustum culling), each drawn as plain
    // boxes past 18 m (Step 23: was 20 m chunks and 24 m; the busy-wave view needed the headroom)
    const BAG_CHUNK = 10, BAG_NEAR = 18
    // (bags well behind the line, on the support trench, get chunks of their own: one chunk spanning both
    // would be too big to be culled or to switch to the plain boxes at the right distance)
    const chunks = new Map<string, THREE.Matrix4[]>()
    const pos = new THREE.Vector3()
    for (const m of mats4) {
      pos.setFromMatrixPosition(m)
      const k = `${Math.floor(pos.x / BAG_CHUNK)},${pos.z > 30 ? 1 : 0}`
      if (!chunks.has(k)) chunks.set(k, [])
      chunks.get(k)!.push(m)
    }
    // Each chunk is a LOD: rounded bags up close, plain boxes further out (Three.js swaps them every frame).
    const farGeo = sandbagFarGeometry('bottom'), fogGeo = sandbagFarGeometry('ends')
    const BAG_FOG = 35 // past this the bags are deep in the fog: top and long sides only
    const off = new THREE.Matrix4()
    for (const [key, list] of chunks) {
      const [k, band] = key.split(',').map(Number)
      const lod = new THREE.LOD()
      lod.position.set(k * BAG_CHUNK + BAG_CHUNK / 2, 0, band ? NET.support.z : 0)
      lod.name = 'sandbags'
      off.makeTranslation(-lod.position.x, 0, -lod.position.z)
      const near = new THREE.InstancedMesh(geo, M.burlap, list.length)
      const far = new THREE.InstancedMesh(farGeo, M.burlap, list.length)
      const fogged = new THREE.InstancedMesh(fogGeo, M.burlap, list.length)
      // (the same instance data as `far`: shared, not copied)
      fogged.instanceMatrix = far.instanceMatrix
      const c = new THREE.Color()
      list.forEach((m, i) => {
        const local = off.clone().multiply(m)
        near.setMatrixAt(i, local)
        far.setMatrixAt(i, local)
        const v = 0.62 + rnd() * 0.45
        c.setRGB(v, v * (0.93 + rnd() * 0.07), v * (0.85 + rnd() * 0.1))
        near.setColorAt(i, c)
        far.setColorAt(i, c)
      })
      fogged.instanceColor = far.instanceColor
      for (const im of [near, far, fogged]) {
        im.computeBoundingSphere()
        im.castShadow = false // thousands of bags: too costly to draw twice on phones
        im.receiveShadow = true
        im.name = 'sandbags'
      }
      lod.addLevel(near, 0)
      lod.addLevel(far, BAG_NEAR)
      lod.addLevel(fogged, BAG_FOG)
      scene.add(lod)
      solids.push(near) // bullets test the detailed bags (raycasts ignore which level is showing)
    }
  }

  // ---------- ladders on the back wall, up to the supply area
  {
    const g: THREE.BufferGeometry[] = []
    for (const lx of T.ladders) {
      const lean = 0.28
      for (const side of [-0.22, 0.22]) {
        const rail = new THREE.BoxGeometry(0.06, 2.4, 0.06)
        rail.rotateX(-lean)
        rail.translate(lx + side, T.floor + 1.15, T.back - 0.35)
        g.push(worldUV(rail, 1))
      }
      for (let k = 0; k < 7; k++) {
        const t = (k + 0.5) / 7
        const rung = new THREE.BoxGeometry(0.44, 0.035, 0.05)
        rung.translate(lx, T.floor + 0.1 + t * 2.2, T.back - 0.67 + t * 0.62)
        g.push(worldUV(rung, 1))
      }
      ladders.push({ x: lx, z: T.back - 0.4, r: 0.55, bottom: T.floor, top: outsideHeight(lx, T.back + 0.9), exitX: lx, exitZ: T.back + 0.9 })
    }
    // over the top: short ladders from the fire step up the front wall, through a gap in the parapet
    for (const lx of T.over) {
      const y0 = T.step, y1 = T.parapet + 0.25, z0 = T.front + 0.42, z1 = T.front - 0.08
      const len = Math.hypot(y1 - y0, z1 - z0), lean = Math.atan2(z0 - z1, y1 - y0)
      for (const side of [-0.22, 0.22]) {
        const rail = new THREE.BoxGeometry(0.06, len, 0.06)
        rail.rotateX(-lean)
        rail.translate(lx + side, (y0 + y1) / 2, (z0 + z1) / 2)
        g.push(worldUV(rail, 1))
      }
      for (let k = 0; k < 5; k++) {
        const t = (k + 0.6) / 5.4
        const rung = new THREE.BoxGeometry(0.44, 0.035, 0.05)
        rung.translate(lx, y0 + t * (y1 - y0), z0 + t * (z1 - z0))
        g.push(worldUV(rung, 1))
      }
      const ez = T.front - 1.1
      ladders.push({ x: lx, z: T.front + 0.3, r: 0.55, bottom: T.floor, top: outsideHeight(lx, ez), exitX: lx, exitZ: ez })
    }
    add(g, M.wood, 'ladders')
  }

  // ---------- dugout entrances: timber frame and a dark way in, in the back wall
  {
    const frame: THREE.BufferGeometry[] = []
    const holes: THREE.BufferGeometry[] = []
    for (const dx of T.dugouts) {
      for (const side of [-0.5, 0.5]) frame.push(boxAt(0.16, 1.7, 0.16, dx + side, T.floor + 0.85, T.back - 0.06, 0, 1))
      frame.push(boxAt(1.3, 0.18, 0.2, dx, T.floor + 1.75, T.back - 0.06, 0, 1))
      const hole = new THREE.PlaneGeometry(0.86, 1.62)
      hole.rotateY(Math.PI)
      hole.translate(dx, T.floor + 0.81, T.back - 0.02)
      holes.push(hole)
      // a few steps going down into the dark
      for (let k = 0; k < 3; k++) frame.push(boxAt(0.84, 0.05, 0.22, dx, T.floor + 0.02 - k * 0.0, T.back - 0.15, 0, 1))
    }
    add(frame, M.wood, 'dugout-frames')
    add(holes, M.dark, 'dugout-holes', false, false)
  }

  // ---------- the trenches behind (Step 23): communication trench and support line. Plank walls round the
  // outline (none where a piece opens into another or into the fire trench), uprights, a mud floor, duckboards
  // laid along each piece, lanterns, sandbags on the support trench's lips and a collapsed stretch (the breach).
  {
    const fire: Rect = { x0: T.x0, x1: T.x1, z0: T.front, z1: T.back }
    const br = NET.breach, sz = NET.support.z + NET.half
    const segs = netWalls(NET_RECTS, [fire]).flatMap((w) => {
      // leave the breach open: the support trench's back wall is broken there
      // ...and open where the HQ dugout's stairs go down (Step 24)
      let parts = [w]
      for (const [c, half] of [[br.x, br.w / 2], [DUGOUT.x, DUGOUT.stairW / 2]] as [number, number][]) {
        parts = parts.flatMap((q) => (q.outZ > 0 && Math.abs(q.z0 - sz) < 0.01 && c + half > q.x0 && c - half < q.x1)
          ? [{ ...q, x1: c - half }, { ...q, x0: c + half }].filter((r) => r.x1 - r.x0 > 0.05) : [q])
      }
      return parts
    })
    const walls: THREE.BufferGeometry[] = [], uprights: THREE.BufferGeometry[] = []
    for (const w of segs) {
      const len = Math.hypot(w.x1 - w.x0, w.z1 - w.z0)
      const n = Math.max(1, Math.ceil(len / 2.4))
      const alongX = Math.abs(w.z1 - w.z0) < 1e-6
      for (let k = 0; k < n; k++) {
        const a = k / n, b = (k + 1) / n
        const x0 = w.x0 + (w.x1 - w.x0) * a, x1 = w.x0 + (w.x1 - w.x0) * b
        const z0 = w.z0 + (w.z1 - w.z0) * a, z1 = w.z0 + (w.z1 - w.z0) * b
        // up to the ground just outside (sampled along the piece), a little proud of it
        let top = -Infinity
        for (let t = 0; t <= 1; t += 0.25) top = Math.max(top, outsideHeight(x0 + (x1 - x0) * t + w.outX * 0.3, z0 + (z1 - z0) * t + w.outZ * 0.3))
        top += 0.12
        const bottom = NET.floor - 0.12, h = top - bottom
        const cx = (x0 + x1) / 2 + w.outX * 0.03, cz = (z0 + z1) / 2 + w.outZ * 0.03
        walls.push(alongX ? boxAt(x1 - x0, h, 0.06, cx, bottom + h / 2, cz, 0, plankScale) : boxAt(0.06, h, z1 - z0, cx, bottom + h / 2, cz, 0, plankScale))
        uprights.push(boxAt(0.1, h + 0.05, 0.1, x0 - w.outX * 0.04, bottom + h / 2, z0 - w.outZ * 0.04, 0, 1))
      }
    }
    add(walls, M.planks, 'net-walls')
    add(uprights, M.wood, 'net-posts')
    // floor: mud under the duckboards; boards across each piece every 0.32 m on two runners
    const floor: THREE.BufferGeometry[] = [], boards: THREE.BufferGeometry[] = []
    for (const r of NET_RECTS) {
      const z0 = Math.max(r.z0, T.back)
      const g = new THREE.PlaneGeometry(r.x1 - r.x0, r.z1 - z0)
      g.rotateX(-Math.PI / 2)
      g.translate((r.x0 + r.x1) / 2, NET.floor - 0.06, (z0 + r.z1) / 2)
      floor.push(worldUV(g, 1 / 3))
      const alongX = r.x1 - r.x0 > r.z1 - z0
      const len = alongX ? r.x1 - r.x0 : r.z1 - z0
      const mid = alongX ? (r.z0 + r.z1) / 2 : (r.x0 + r.x1) / 2
      for (let t = 0.2; t < len - 0.1; t += 0.42) {
        const jit = (rnd() - 0.5) * 0.05
        boards.push(alongX ? boxAt(0.09, 0.035, 0.95, r.x0 + t, NET.floor - 0.018, mid + jit, (rnd() - 0.5) * 0.06, 1) : boxAt(0.95, 0.035, 0.09, mid + jit, NET.floor - 0.018, z0 + t, (rnd() - 0.5) * 0.06, 1))
      }
    }
    const fm = add(floor, M.mud, 'net-floor', false)!
    fm.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(fm.geometry.getAttribute('position').count * 3).fill(0.55), 3))
    add(boards, M.wood, 'net-duckboards', false)
    // the breach: a slope of fallen earth and a couple of broken boards down into the support trench
    {
      const g = new THREE.PlaneGeometry(br.w + 0.4, 2.6, 4, 4)
      g.rotateX(-Math.PI / 2 + 0.62)
      g.translate(br.x, (NET.floor + outsideHeight(br.x, sz + 1.2)) / 2, sz + 0.25)
      const m = add([worldUV(g, 1 / 3)], M.mud, 'net-breach', false)!
      m.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(m.geometry.getAttribute('position').count * 3).fill(0.62), 3))
      add([boxAt(1.6, 0.05, 0.22, br.x - 0.4, NET.floor + 0.25, sz - 0.2, 0.5, 1), boxAt(1.2, 0.05, 0.2, br.x + 0.7, NET.floor + 0.1, sz - 0.4, -0.9, 1)], M.planks, 'net-breach-boards', false)
    }
    // lanterns: at the zig-zag's corners and along the support line
    for (const [lx, lz] of [[1.6, 9], [6.4, 27]] as [number, number][]) lanterns.push(new THREE.Vector3(lx, NET.floor + 1.5, lz))
    for (let x = NET.support.x0 + 6; x < NET.support.x1; x += 14) lanterns.push(new THREE.Vector3(x, NET.floor + 1.5, NET.support.z - NET.half + 0.14))
    // the HQ dugout's lantern, hung from the middle of its ceiling (its warm light: fires.ts lights the nearest lanterns)
    lanterns.push(new THREE.Vector3(DUGOUT.x + 0.6, DUGOUT.room.ceil - 0.32, (DUGOUT.room.z0 + DUGOUT.room.z1) / 2 + 0.4))
    // the fire in the ruined farm (Step 25): counted as a lantern so the nearest-lantern lights light it
    { const [fx, fz] = RUIN.slots.fire; lanterns.push(new THREE.Vector3(fx, outsideHeight(fx, fz) + 0.9, fz)) }
  }

  // ---------- props in the trench: ammo crates in niches by the back wall, lanterns, sandbag piles
  {
    const crates: THREE.BufferGeometry[] = []
    const iron: THREE.BufferGeometry[] = []
    const lamp: THREE.BufferGeometry[] = []
    for (let x = T.x0 + 4; x < T.x1 - 3; x += 7 + rnd() * 6) {
      if (T.ladders.some((l) => Math.abs(l - x) < 1.6) || T.dugouts.some((d) => Math.abs(d - x) < 1.8) || inGap(x, 1.2)) continue
      const n = 1 + Math.floor(rnd() * 3)
      for (let k = 0; k < n; k++) {
        const w = 0.6, h = 0.34, d = 0.38
        const cx = x + (k % 2) * 0.62, cy = T.duck + h / 2 + Math.floor(k / 2) * h
        crates.push(boxAt(w, h, d, cx, cy, T.back - 0.25, (rnd() - 0.5) * 0.1, 1.6))
        iron.push(boxAt(w + 0.01, 0.03, d + 0.01, cx, cy + 0.08, T.back - 0.25, 0, 1))
      }
      boxes.push({ minX: x - 0.35, maxX: x + 0.35 + (n > 1 ? 0.62 : 0), minZ: T.back - 0.45, maxZ: T.back, top: T.duck + 0.34 * Math.ceil(n / 2) })
    }
    // lanterns hung on the back-wall uprights every ~9 m
    for (let x = T.x0 + 5; x < T.x1; x += 9) {
      const p = new THREE.Vector3(x, T.floor + 1.55, T.back - 0.14)
      lanterns.push(p)
      lamp.push(boxAt(0.12, 0.16, 0.12, p.x, p.y, p.z, 0, 4))
      iron.push(boxAt(0.14, 0.02, 0.14, p.x, p.y + 0.09, p.z, 0, 1))
      iron.push(boxAt(0.02, 0.12, 0.02, p.x, p.y + 0.16, p.z + 0.04, 0, 1))
    }
    add(crates, M.wood, 'crates')
    add(iron, M.iron, 'iron', true, false)
    const glass = new THREE.MeshStandardMaterial({ color: 0x2a2014, emissive: 0xff9030, emissiveIntensity: 1.1, roughness: 0.3 })
    add(lamp, glass, 'lantern-glass', false, false)
  }

  // ---------- supply area behind the lines: crate stacks, tents, duckboard paths
  {
    const crates: THREE.BufferGeometry[] = []
    const tents: THREE.BufferGeometry[] = []
    for (let k = 0; k < 28; k++) {
      const cx = -92 + rnd() * 184, cz = 5 + rnd() * 25
      if (T.ladders.some((l) => Math.abs(l - cx) < 3) && cz < 8) continue
      if (onNet(cx + 0.8, cz, 1.8)) continue
      const y0 = outsideHeight(cx, cz)
      const n = 2 + Math.floor(rnd() * 5)
      for (let i = 0; i < n; i++) crates.push(boxAt(0.8, 0.5, 0.55, cx + (i % 3) * 0.82, y0 + 0.25 + Math.floor(i / 3) * 0.5, cz, (rnd() - 0.5) * 0.15, 1.6))
      boxes.push({ minX: cx - 0.45, maxX: cx + 2.1, minZ: cz - 0.35, maxZ: cz + 0.35, top: y0 + 0.5 * Math.ceil(n / 3) })
    }
    for (let k = 0; k < 9; k++) {
      const cx = -86 + k * 21 + rnd() * 5, cz = 22 + rnd() * 10
      if (onNet(cx, cz, 3)) continue
      const y0 = outsideHeight(cx, cz)
      // ridge tent: a triangular prism (open-ended cylinder with 3 sides) lying along x, plus end flaps
      const g = new THREE.CylinderGeometry(1.5, 1.5, 4.2, 3, 1, false)
      g.rotateZ(Math.PI / 2)
      g.rotateX(-Math.PI / 2) // apex up
      g.scale(1, 1.15, 1)
      g.translate(cx, y0 + 0.82, cz)
      tents.push(worldUV(g, 1))
      // guy-rope poles
      for (const sx of [-2.2, 2.2]) crates.push(boxAt(0.06, 2.3, 0.06, cx + sx, y0 + 1.1, cz, 0, 1))
      boxes.push({ minX: cx - 2.2, maxX: cx + 2.2, minZ: cz - 1.6, maxZ: cz + 1.6, top: y0 + 3 })
    }
    add(crates, M.wood, 'supply-crates')
    add(tents, M.canvas, 'tents')
  }

  // ---------- no-man's-land: wire, pickets, dead trees, puddles in craters, debris
  // the wire belts (wire.ts, Sound chat): pickets and posts merge with the iron and wood, the wire is one mesh, nothing is solid
  const built = buildWire(rnd, outsideHeight, T.wire)
  const wire: MapBuild['wire'] = built.wire
  add(built.pickets.map((g) => worldUV(g, 1)), M.iron, 'pickets', true, false)
  add(built.posts.map((g) => worldUV(g, 1)), M.wood, 'wire-posts', true, false)
  {
    const wm = wireMaterial()
    for (const g of built.chunks) { // Sound chat: the wire in ~42 m pieces, so what's behind you isn't drawn
      const lines = new THREE.Mesh(g, wm)
      lines.name = 'wire'
      lines.castShadow = false
      lines.receiveShadow = true
      scene.add(lines)
    }
  }
  // no-man's-land detail: the fallen, kit, wreckage, ruined wall, duckboard tracks (field.ts, Sound chat)
  { const f = buildField(rnd, outsideHeight, T.wire, { wood: M.wood, bark: M.bark }); placeField(f, scene, add); boxes.push(...f.boxes) }
  {
    // dead, shell-stripped trees: tapered trunks snapped off at the top, a few broken limbs
    const trunks: THREE.BufferGeometry[] = []
    for (let k = 0; k < 46; k++) {
      const x = -130 + rnd() * 260, z = -12 - rnd() * 140
      const y0 = outsideHeight(x, z)
      const h = 3 + rnd() * 9, r = 0.12 + rnd() * 0.18
      const g = new THREE.CylinderGeometry(r * (0.3 + rnd() * 0.3), r, h, 7, 4)
      // bend the trunk a little
      const p = g.getAttribute('position') as THREE.BufferAttribute
      const bx = (rnd() - 0.5) * 0.4, bz = (rnd() - 0.5) * 0.4
      for (let i = 0; i < p.count; i++) {
        const t = (p.getY(i) + h / 2) / h
        p.setX(i, p.getX(i) + bx * t * t * h * 0.15)
        p.setZ(i, p.getZ(i) + bz * t * t * h * 0.15)
      }
      g.translate(x, y0 + h / 2 - 0.2, z)
      trunks.push(g)
      const limbs = Math.floor(rnd() * 4)
      for (let l = 0; l < limbs; l++) {
        const lh = 0.8 + rnd() * 2
        const lg = new THREE.CylinderGeometry(r * 0.15, r * 0.35, lh, 5)
        lg.translate(0, lh / 2, 0)
        lg.rotateZ((rnd() - 0.5) * 2.2)
        lg.rotateY(rnd() * Math.PI * 2)
        lg.translate(x, y0 + h * (0.45 + rnd() * 0.45), z)
        trunks.push(lg)
      }
    }
    add(trunks, M.bark, 'dead-trees', true, true)
    // water lying in the deeper craters
    const pools: THREE.BufferGeometry[] = []
    for (const c of craters) {
      if (c.d < 0.7 || c.z > -4) continue
      const lvl = outsideHeight(c.x, c.z) + c.d * 0.35
      const g = new THREE.CircleGeometry(c.r * Math.sqrt(1 - Math.min(0.95, (c.d * 0.35) / c.d)) * 0.95, 20)
      g.rotateX(-Math.PI / 2)
      g.translate(c.x, lvl, c.z)
      pools.push(worldUV(g, 1))
    }
    const pm = add(pools, M.pool, 'crater-water', false, false)
    if (pm) { pm.castShadow = false; pm.receiveShadow = false } // the water shows the sky's glow, not the crater rim's shadow
  }

  // ---------- the German line, 150 m out: a long zig-zag sandbag parapet with shelled gaps, a picket line of
  // wire posts in front and a few lamps. Mostly seen as a dark lumpy horizon in flare light; you can walk to it.
  {
    const sack = (M.burlap as THREE.MeshStandardMaterial).clone()
    sack.vertexColors = false
    sack.color.setHex(0x7d725e)
    const bags: THREE.BufferGeometry[] = [], posts: THREE.BufferGeometry[] = []
    const lineZ = (x: number) => T.german + (Math.floor((x + 200) / 9) % 2 ? 1.8 : 0) + Math.sin(x * 0.031) * 3
    for (let x = -130; x < 130; x += 1.3) {
      if (vnoise(x * 0.07, 3.1) < 0.2) continue // shelled flat
      const z = lineZ(x), y0 = outsideHeight(x, z)
      const layers = 2 + (rnd() < 0.5 ? 1 : 0)
      for (let l = 0; l < layers; l++) bags.push(boxAt(1.25, 0.3, 0.62, x + (l % 2) * 0.6, y0 + 0.12 + l * 0.27, z + (rnd() - 0.5) * 0.15, (rnd() - 0.5) * 0.12, 1))
      boxes.push({ minX: x - 0.65, maxX: x + 1.25, minZ: z - 0.4, maxZ: z + 0.4, top: y0 + 0.3 + layers * 0.27 })
    }
    for (let x = -128; x < 128; x += 2.6 + rnd() * 1.4) {
      const z = lineZ(x) + 5 + (rnd() - 0.5) * 1.2, y0 = outsideHeight(x, z)
      if (rnd() < 0.15) continue
      const h = 0.9 + rnd() * 0.5
      posts.push(boxAt(0.07, h, 0.07, x, y0 + h / 2 - 0.1, z, rnd(), 1))
    }
    add(bags, sack, 'german-line', false, true)
    add(posts, M.wood, 'german-pickets', false, true)
    for (const lx of [-96, -51, -12, 31, 74, 108]) { const z = lineZ(lx) + 0.6; lanterns.push(new THREE.Vector3(lx, outsideHeight(lx, z) + 0.9, z)) }
  }

  // more detail: photo-scanned shattered stumps and fallen trunks across no-man's-land, crates, buckets and drums
  // behind the line (engine/scanprops.ts; their own random numbers, so nothing above moves)
  const dressRear = () => {
    const r = mulberry(515), S = SCAN_DRESS
    const field = (n: number, z0: number, z1: number, pose: (x: number, z: number) => THREE.Matrix4): THREE.Matrix4[] => {
      const out: THREE.Matrix4[] = []
      for (let i = 0; i < n * 4 && out.length < n; i++) {
        const x = -125 + r() * 250, z = z0 + r() * (z1 - z0)
        if (ruinFlat(x, z) > 0 || T.wire.some((w) => Math.abs(z - w) < 1.5)) continue
        out.push(pose(x, z))
      }
      return out
    }
    const behind = (n: number, pose: (x: number, z: number) => THREE.Matrix4, solid = 0): THREE.Matrix4[] => {
      const out: THREE.Matrix4[] = []
      for (let i = 0; i < n * 6 && out.length < n; i++) {
        const x = -90 + r() * 180, z = 4 + r() * 30
        if (inTrench(x, z) || onNet(x, z, 1.4) || Math.abs(x - DUGOUT.x) < 3 && z > 38) continue
        out.push(pose(x, z))
        if (solid) boxes.push({ minX: x - 0.5, maxX: x + 0.5, minZ: z - 0.5, maxZ: z + 0.5, top: outsideHeight(x, z) + solid })
      }
      return out
    }
    const mud = 0x8a7e70
    void placeScans(scene, [
      { id: 'tree_stump_01', poses: field(S.stumps, -14, -150, (x, z) => scanPose(x, outsideHeight(x, z) - 0.12, z, r() * 6.3, 0.8 + r() * 0.6, (r() - 0.5) * 0.15, (r() - 0.5) * 0.15)), tint: 0x7d756c }, // no shadows: the phone budget
      { id: 'dead_tree_trunk', poses: field(S.trunks, -10, -150, (x, z) => scanPose(x, outsideHeight(x, z) - 0.08, z, r() * 6.3, 1.1 + r() * 1.2, 0, (r() - 0.5) * 0.12)), tint: 0x6f6860 },
      { id: 'old_military_crate', poses: behind(S.crates, (x, z) => scanPose(x, outsideHeight(x, z), z, r() * 6.3, 1), 0.35), tint: mud },
      { id: 'wooden_crate_02', poses: behind(S.boxes, (x, z) => scanPose(x, outsideHeight(x, z), z, r() * 6.3, 1), 0.5), tint: mud },
      { id: 'Barrel_01', poses: behind(S.drums, (x, z) => scanPose(x, outsideHeight(x, z), z, r() * 6.3, 1), 0.9), cast: true, tint: 0x7a6e62 },
      { id: 'wooden_bucket_01', poses: behind(S.buckets, (x, z) => { const tip = r() < 0.4 ? 1.5 : 0; return scanPose(x, outsideHeight(x, z) + (tip ? 0.17 : 0), z, r() * 6.3, 1, tip) }), tint: mud },
    ], <T>(o: T) => o, () => true, 'scan')
  }

  const walk: Walkable = { ground: groundAt, boxes, ladders, minX: T.x0 + 0.4, maxX: T.x1 - 0.4, minZ: -200, maxZ: 120 }
  return { dressRear, walk, solids, lanterns, wire, mats: { burlap: M.burlap, planks: M.planks, wood: M.wood, canvas: M.canvas, iron: M.iron, mud: M.mud }, net: { rects: NET_RECTS, graph: NET_GRAPH } }
}
