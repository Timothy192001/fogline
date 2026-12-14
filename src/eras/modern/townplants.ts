// Realism stage 15 (B5): green round Ridgeway, so a night out there reads like the edge of a wood and not a car
// park on a plain. A dark forest floor past the town edge; a belt of tall, straight-trunked trees round it (pines
// and broadleaves, a few more on the playing field); long grass and weeds on the field, along the verges and out in
// the trees, swaying in the wind. Everything is instanced: one draw call per kind (grass, pines, broadleaves).
// Counts follow the quality tier.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Tracker } from '../../genre/track.ts'
import { BLOCKS, blockRect, TOWN } from './ridgeway.ts'
import { makeWet } from './wet.ts'
import { terrainAt } from './terrain.ts'

/** Tim: how much green, per quality tier (multiplier), and where. */
export const TOWN_PLANTS = {
  tier: { low: 0.35, medium: 1, high: 1.5 } as Record<string, number>,
  grass: { field: 2800, verge: 1300, wood: 1600 } /* step 1: fewer card tufts in the wood; scanned ferns and rocks there now */,
  /** C3: fern clumps in the wood and round the field's edge. */
  ferns: { wood: 140, field: 120 },
  trees: { wood: 420, field: 12 },
  /** The wood: from the town edge (m from the middle) out to here. */
  woodFrom: 83, woodTo: 150,
  floor: 0x6a7058, // tints the leaf-litter texture (C1)
  wind: 0.12,
}

/** Step 6: anisotropic filtering for the ground and bark textures (HoldfastApp sets it from the GPU). */
let groundAniso = 4
export function setGroundAniso(n: number): void { groundAniso = Math.max(1, n) }

/** Realism stage 16 (C1): a tiling Poly Haven (CC0) ground texture pair, `tile` metres a repeat over a plane `size` m wide. */
export function groundMaps(t: Tracker, name: string, size: number, tile: number): { map: THREE.Texture; normalMap: THREE.Texture } {
  const L = new THREE.TextureLoader()
  const one = (file: string, srgb: boolean): THREE.Texture => {
    const x = t.track(L.load(`./textures/${file}`))
    x.wrapS = x.wrapT = THREE.RepeatWrapping; x.repeat.set(size / tile, size / tile); x.anisotropy = groundAniso
    if (srgb) x.colorSpace = THREE.SRGBColorSpace
    return x
  }
  return { map: one(`${name}_col.jpg`, true), normalMap: one(`${name}_nor.jpg`, false) }
}

const WIND = { uPlantT: { value: 0 }, uPlantAmp: { value: TOWN_PLANTS.wind } }

type Rgb = [number, number, number]
function shade(g: THREE.BufferGeometry, col: (x: number, y: number) => Rgb): void {
  const p = g.attributes.position, c = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) { const [r, gg, b] = col(p.getX(i), p.getY(i)); c[i * 3] = r; c[i * 3 + 1] = gg; c[i * 3 + 2] = b }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3))
}

/** The forest floor over the hills (terrain.ts): a grid `size` m across, fine (`fine` m) near the town where you
 *  see it close, coarser and coarser out to the fog. Lies flat in the xz plane already (no rotation). */
export function terrainGrid(size: number, fine: number, fineTo: number): THREE.BufferGeometry {
  const half = size / 2, ticks: number[] = []
  for (let x = 0, step = fine; x < half; ) { ticks.push(x); x += step; if (x > fineTo) step *= 1.3 }
  ticks.push(half)
  const xs = [...ticks.slice(1).reverse().map((v) => -v), ...ticks]
  const n = xs.length, pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), idx: number[] = []
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, x = xs[i], z = xs[j]
    pos[k * 3] = x; pos[k * 3 + 1] = terrainAt(x, z); pos[k * 3 + 2] = z
    uv[k * 2] = (x + half) / size; uv[k * 2 + 1] = 1 - (z + half) / size
  }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; idx.push(a, c, b, b, c, d) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(idx); g.computeVertexNormals()
  return g
}

/** Blades on a card: an alpha texture of thin tapering strokes. */
function bladeTexture(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128
  const g = c.getContext('2d')!
  let s = 9
  const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  g.fillStyle = '#fff'
  for (let i = 0; i < 95; i++) { // Realism stage 16 (C3): twice the blades, a fuller tuft
    const x = 4 + r() * 120, h = 34 + r() * 92, lean = (r() - 0.5) * 34, w = 1.6 + r() * 2.4
    g.beginPath(); g.moveTo(x - w, 128); g.quadraticCurveTo(x + lean * 0.3, 128 - h * 0.5, x + lean, 128 - h); g.quadraticCurveTo(x + lean * 0.3 + w * 0.4, 128 - h * 0.5, x + w, 128); g.fill()
  }
  const t = new THREE.CanvasTexture(c)
  t.anisotropy = 4
  return t
}

/** Realism stage 16 (C3): a fern frond on a card (alpha): a stem with leaflets that shrink to the tip. */
function frondTexture(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineWidth = 2
  g.beginPath(); g.moveTo(32, 256); g.quadraticCurveTo(30, 120, 34, 4); g.stroke()
  for (let y = 250; y > 10; y -= 7) {
    const k = Math.sin(((256 - y) / 256) * Math.PI) * 0.85 + 0.15, w = 28 * k
    for (const sd of [-1, 1]) { g.beginPath(); g.ellipse(32 + sd * w * 0.5, y - 3, w * 0.5, 3.2, sd * -0.35, 0, Math.PI * 2); g.fill() }
  }
  const t = new THREE.CanvasTexture(c)
  t.anisotropy = 4
  return t
}

/** A fern clump: fronds arching out from the middle. */
function fernGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < 7; i++) {
    const g = new THREE.PlaneGeometry(0.3, 0.8, 1, 2)
    const p = g.attributes.position
    for (let k = 0; k < p.count; k++) { const y = p.getY(k) + 0.4; p.setXYZ(k, p.getX(k), y * 0.95 - y * y * 0.3, -y * 0.3 - y * y * 0.25) } // rising, then arching out
    g.rotateY((i / 7) * Math.PI * 2 + i * 0.4)
    parts.push(g)
  }
  const g = mergeGeometries(parts, false)!
  for (const q of parts) q.dispose()
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0)
  shade(g, (_x, y) => { const k = Math.min(1, y / 0.5); return [0.05 + 0.08 * k, 0.07 + 0.12 * k, 0.035 + 0.04 * k] }) // night look: darker still; darker than grass: ferns grow in shade
  return g
}

/** Three crossed cards. */
function cards(w: number, h: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < 3; i++) { const g = new THREE.PlaneGeometry(w, h, 1, 1); g.translate(0, h / 2, 0); g.rotateY(i * Math.PI / 3); parts.push(g) }
  const g = mergeGeometries(parts, false)!
  for (const p of parts) p.dispose()
  // normals straight up: a tuft is lit like the ground it grows from, not as black cut-outs against it
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0)
  shade(g, (_x, y) => { const k = y / h; return [0.16 + 0.3 * k, 0.2 + 0.34 * k, 0.1 + 0.16 * k] }) // dark at the roots, lit at the tips
  return g
}

// ---- Realism stage 16 (C2): trees with bark and leaves. A trunk mesh (bark texture) and a foliage mesh (cards
// painted with leaves or needles, shaded as one rounded crown) per kind: four draw calls for the whole wood. ----

const rnd = (seed: number): (() => number) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647 } }

/** Leaves on a card: many small leaves in clusters, several greens. The colour runs under the gaps too (only the
 *  alpha has the holes), so shrunk copies of it (mipmaps) do not darken the leaves with black from the gaps. */
function leafTexture(needles: boolean): THREE.Texture {
  const N = 256
  const draw = (g: CanvasRenderingContext2D, mask: boolean): void => {
    const r = rnd(needles ? 5 : 3)
    const green = (): string => { const k = 0.6 + r() * 0.5; return mask ? '#fff' : `rgb(${Math.round((needles ? 46 : 62) * k)},${Math.round((needles ? 70 : 92) * k)},${Math.round((needles ? 38 : 40) * k)})` }
    if (needles) { // drooping twigs, each a spine with needles both sides
      for (let i = 0; i < 44; i++) {
        const x = 14 + r() * 228, y = 10 + r() * 120, len = 70 + r() * 110, a = Math.PI / 2 + (r() - 0.5) * 0.9
        g.strokeStyle = green(); g.lineWidth = 1.4
        for (let k = 0; k < len; k += 3) {
          const px = x + Math.cos(a) * k, py = y + Math.sin(a) * k, w = 14 * (1 - k / len) + 4
          g.beginPath(); g.moveTo(px, py); g.lineTo(px - w, py + w * 0.6); g.moveTo(px, py); g.lineTo(px + w, py + w * 0.6); g.stroke()
        }
      }
    } else {
      for (let cl = 0; cl < 70; cl++) {
        const cx = 18 + r() * 220, cy = 18 + r() * 220
        for (let i = 0; i < 18; i++) {
          const x = cx + (r() - 0.5) * 50, y = cy + (r() - 0.5) * 50, rot = r() * Math.PI
          g.fillStyle = green(); g.beginPath(); g.ellipse(x, y, 7 + r() * 5, 3 + r() * 2.5, rot, 0, Math.PI * 2); g.fill()
        }
      }
    }
  }
  const mk = (): CanvasRenderingContext2D => { const c = document.createElement('canvas'); c.width = c.height = N; return c.getContext('2d', { willReadFrequently: true })! }
  const col = mk(), msk = mk()
  col.fillStyle = needles ? 'rgb(36,54,30)' : 'rgb(48,70,32)'; col.fillRect(0, 0, N, N); draw(col, false)
  msk.fillStyle = '#000'; msk.fillRect(0, 0, N, N); draw(msk, true)
  const c = col.getImageData(0, 0, N, N).data, m = msk.getImageData(0, 0, N, N).data
  const out = new Uint8Array(N * N * 4)
  // stored already linear in a plain RGBA texture: shrinking an sRGB-format data texture (mipmaps) fails on some GPUs
  const lin = new Uint8Array(256); for (let v = 0; v < 256; v++) lin[v] = Math.round(Math.pow(v / 255, 2.2) * 255)
  for (let i = 0; i < N * N; i++) { out[i * 4] = lin[c[i * 4]]; out[i * 4 + 1] = lin[c[i * 4 + 1]]; out[i * 4 + 2] = lin[c[i * 4 + 2]]; out[i * 4 + 3] = m[i * 4] }
  // the smaller copies are made here (the GPU's own can fail on these): colour averaged, and the alpha lifted a
  // little per level so a far crown keeps its fullness instead of thinning to nothing under the cut-out
  const mips: { data: Uint8Array; width: number; height: number }[] = [{ data: out, width: N, height: N }]
  for (let w = N / 2, lv = 1; w >= 1; w /= 2, lv++) {
    const src = mips[mips.length - 1], sw = src.width, d = new Uint8Array(w * w * 4)
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) for (let ch = 0; ch < 4; ch++) {
      const at = (xx: number, yy: number): number => src.data[((yy * sw) + xx) * 4 + ch]
      let v = (at(x * 2, y * 2) + at(x * 2 + 1, y * 2) + at(x * 2, y * 2 + 1) + at(x * 2 + 1, y * 2 + 1)) / 4
      if (ch === 3) v = Math.min(255, v * (1 + 0.12 * lv))
      d[(y * w + x) * 4 + ch] = Math.round(v)
    }
    mips.push({ data: d, width: w, height: w })
  }
  const t = new THREE.DataTexture(out, N, N, THREE.RGBAFormat)
  t.mipmaps = mips as unknown as THREE.DataTexture['mipmaps']
  t.anisotropy = 4; t.generateMipmaps = false
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.flipY = false
  t.needsUpdate = true
  return t
}

/** Cards spread through a crown; normals point out from the crown's middle so the mass shades as one round shape. */
function foliage(r: () => number, blobs: { x: number; y: number; z: number; rad: number }[], cardsPer: number, size: number, droop: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const mid = new THREE.Vector3(), v = new THREE.Vector3(), n = new THREE.Vector3()
  for (const b of blobs) mid.add(v.set(b.x, b.y, b.z)).multiplyScalar(1)
  mid.divideScalar(blobs.length)
  for (const b of blobs) for (let i = 0; i < cardsPer; i++) {
    const g = new THREE.PlaneGeometry(size * (0.8 + r() * 0.5), size * (0.8 + r() * 0.5))
    g.rotateX(-Math.PI / 2 + (r() - 0.5) * 1.6 + droop); g.rotateY(r() * Math.PI * 2)
    const u = r() * Math.PI * 2, w = Math.acos(2 * r() - 1), d = b.rad * Math.cbrt(r())
    g.translate(b.x + Math.sin(w) * Math.cos(u) * d, b.y + Math.cos(w) * d * 0.7, b.z + Math.sin(w) * Math.sin(u) * d)
    parts.push(g)
  }
  const g = mergeGeometries(parts, false)!
  for (const p of parts) p.dispose()
  const P = g.attributes.position, N = g.attributes.normal
  let lo = Infinity, hi = -Infinity
  for (let i = 0; i < P.count; i++) { lo = Math.min(lo, P.getY(i)); hi = Math.max(hi, P.getY(i)) }
  shade(g, (_x, y) => { const k = (y - lo) / Math.max(0.1, hi - lo); const e = 0.55 + 0.45 * k; return [e, e, e] }) // inner and lower leaves darker
  for (let i = 0; i < P.count; i++) {
    n.set(P.getX(i) - mid.x, 0, P.getZ(i) - mid.z).normalize().multiplyScalar(0.8); n.y = 0.9 + (P.getY(i) - mid.y) * 0.15; n.normalize() // mostly up: the shaded side is dim, not black
    N.setXYZ(i, n.x, n.y, n.z)
  }
  return g
}

function trunk(h: number, r0: number, r1: number, forks: number, r: () => number): THREE.BufferGeometry {
  const main = new THREE.CylinderGeometry(r1, r0, h, 9, 3).translate(0, h / 2, 0)
  { // night look: a root flare and a slightly uneven trunk, so a near tree reads as a real one
    const P = main.attributes.position
    for (let i = 0; i < P.count; i++) {
      const y = P.getY(i), a = Math.atan2(P.getZ(i), P.getX(i))
      const k = 1 + 0.55 * Math.exp(-y * 2.2) * (0.75 + 0.25 * Math.sin(a * 5 + h)) + 0.04 * Math.sin(a * 3 + y * 0.7)
      P.setX(i, P.getX(i) * k); P.setZ(i, P.getZ(i) * k)
    }
    main.computeVertexNormals()
  }
  const parts: THREE.BufferGeometry[] = [main]
  for (let i = 0; i < forks; i++) {
    const a = (i / forks) * Math.PI * 2 + r()
    parts.push(new THREE.CylinderGeometry(r1 * 0.35, r1 * 0.75, 3, 5).translate(0, 1.5, 0).rotateZ(0.55 + r() * 0.3).rotateY(a).translate(0, h * (0.82 + r() * 0.1), 0))
  }
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()), false)!
  for (const p of parts) p.dispose()
  shade(g, (_x, y) => { const e = 0.55 + 0.45 * Math.min(1, y / 2); return [e, e, e] }) // darker at the foot
  return g
}

/** A tall pine: a long bare trunk; drooping needle branches in tiers high up. */
function pineParts(): { wood: THREE.BufferGeometry; leaves: THREE.BufferGeometry } {
  const r = rnd(61), blobs: { x: number; y: number; z: number; rad: number }[] = []
  for (let i = 0; i < 6; i++) blobs.push({ x: 0, y: 8.6 + i * 1.25, z: 0, rad: 2.0 - i * 0.3 })
  return { wood: trunk(16, 0.46, 0.16, 0, r), leaves: foliage(r, blobs, 12, 2.6, 0.35) }
}

/** A broadleaf: a straight trunk, a fork and a broad, loose crown of leaf clusters. */
function broadParts(): { wood: THREE.BufferGeometry; leaves: THREE.BufferGeometry } {
  const r = rnd(41), blobs: { x: number; y: number; z: number; rad: number }[] = [{ x: 0, y: 11.2, z: 0, rad: 1.8 }]
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + r() * 0.5, d = 1.6 + r() * 0.8; blobs.push({ x: Math.cos(a) * d, y: 9.8 + r() * 2, z: Math.sin(a) * d, rad: 1.3 + r() * 0.5 }) }
  return { wood: trunk(11, 0.56, 0.26, 3, r), leaves: foliage(r, blobs, 11, 2.5, 0) }
}

/** Sway the tops in the wind (instanced; the higher, the more). */
export function sway(m: THREE.Material, stiff: number, flatLit = false, crown = false): void {
  const prev = m.onBeforeCompile
  m.onBeforeCompile = (sh, rr) => {
    prev.call(m, sh, rr)
    sh.uniforms.uPlantT = WIND.uPlantT; sh.uniforms.uPlantAmp = WIND.uPlantAmp
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uPlantT, uPlantAmp;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec3 ip = instanceMatrix[3].xyz;
          float ph = uPlantT * 1.3 + ip.x * 0.21 + ip.z * 0.17;
          float w = sin(ph) * 0.6 + sin(ph * 2.3 + 1.7) * 0.3 + sin(ph * 5.1) * 0.1;
          float k = uPlantAmp * transformed.y * transformed.y * ${stiff.toFixed(3)};
          transformed.x += w * k; transformed.z += cos(ph * 0.8) * k * 0.5;
        }`)
    // grass: both faces lit as the ground is (a back face would otherwise flip the normal down and go black)
    // a crown: the card's back face keeps the crown's outward normal (no flip), so leaves light as one mass
    if (crown) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal);')
    if (flatLit) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);')
  }
  m.customProgramCacheKey = () => `town-plant-${stiff}-${flatLit}-${crown}`
}

export class TownPlants {
  private time = 0

  constructor(t: Tracker, root: THREE.Object3D, tier: string) {
    const P = TOWN_PLANTS, mul = P.tier[tier] ?? 1
    let s = 17
    const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647 }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3()
    const at = (x: number, z: number, yaw: number, sxz: number, sy: number): THREE.Matrix4 => {
      q.setFromEuler(e.set((r() - 0.5) * 0.06, yaw, (r() - 0.5) * 0.06))
      return m4.compose(v.set(x, terrainAt(x, z) - 0.08 * sy, z), q, sc.set(sxz, sy, sxz)).clone() // on the hills, the foot a little sunk in
    }
    const half = TOWN.size / 2
    // the forest floor past the town's paving, out to where the fog closes in (no sky showing under its edge)
    const floor = new THREE.Mesh(t.track(terrainGrid(1100, tier === 'low' ? 10 : 6, 150)), t.track(new THREE.MeshStandardMaterial({ color: P.floor, roughness: 1, ...groundMaps(t, 'ph_leaves', 1100, 3.5) })))
    floor.position.y = -0.03; floor.receiveShadow = true; floor.name = 'forest-floor'
    makeWet(floor.material as THREE.MeshStandardMaterial, 'wood') // step 4: damp leaves
    root.add(floor)
    // the far treeline: a ring inside the camera's reach with a ragged top, lost in the fog (fog colour by night or day)
    const ring = new THREE.CylinderGeometry(330, 330, 1, 720, 1, true)
    const rp = ring.attributes.position
    for (let i = 0; i < rp.count; i++) {
      const hill = terrainAt(rp.getX(i), rp.getZ(i))
      if (rp.getY(i) < 0) { rp.setY(i, hill - 2); continue }
      const a = Math.atan2(rp.getZ(i), rp.getX(i))
      rp.setY(i, hill + 22 + Math.sin(a * 23) * 3 + Math.sin(a * 61 + 1.3) * 2 + Math.sqrt(Math.abs(Math.sin(a * 83 + Math.sin(a * 7) * 2))) * 4 + r() * 1.2) // rounded crowns, dips between
    }
    const line = new THREE.Mesh(t.track(ring), t.track(new THREE.MeshBasicMaterial({ color: 0x0c0f0b, side: THREE.BackSide })))
    line.name = 'far-treeline'; line.frustumCulled = false
    root.add(line)
    const inWood = (): [number, number] => {
      for (;;) {
        const x = (r() * 2 - 1) * P.woodTo, z = (r() * 2 - 1) * P.woodTo
        if (Math.max(Math.abs(x), Math.abs(z)) > P.woodFrom) return [x, z]
      }
    }
    // trees
    const pines: THREE.Matrix4[] = [], broad: THREE.Matrix4[] = []
    for (let i = 0; i < Math.round(P.trees.wood * mul); i++) {
      const [x, z] = inWood(), k = 0.8 + r() * 0.45
      ;(r() < 0.55 ? pines : broad).push(at(x, z, r() * 6.28, k, k * (0.85 + r() * 0.35)))
    }
    const field = blockRect(BLOCKS.find((b) => b.id === 'lot-se')!)
    for (let i = 0; i < Math.round(P.trees.field * Math.min(1, mul)); i++) { // along the field's far edges
      const side = r() < 0.5, f = r()
      const x = side ? field.x1 - 2 - r() * 2 : field.x0 + f * (field.x1 - field.x0), z = side ? field.z0 + f * (field.z1 - field.z0) : field.z1 - 2 - r() * 2
      broad.push(at(x, z, r() * 6.28, 0.9, 0.9 + r() * 0.2))
    }
    const inst = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], cast: boolean, tint = 0): void => {
      if (!list.length) return
      const m = new THREE.InstancedMesh(t.track(geo), mat, list.length)
      list.forEach((x, i) => m.setMatrixAt(i, x))
      if (tint) { const c = new THREE.Color(); list.forEach((_x, i) => m.setColorAt(i, c.setRGB(1 - tint * r(), 1 - tint * 0.6 * r(), 1 - tint * r() * 1.2))) } // C3: no two tufts quite alike
      m.computeBoundingSphere(); m.castShadow = cast; m.receiveShadow = !name.endsWith('leaves') && !name.endsWith('needles'); m.name = name
      root.add(m)
    }
    const barkMaps = groundMaps(t, 'ph_bark', 1, 1)
    barkMaps.map.repeat.set(2, 6); barkMaps.normalMap.repeat.set(2, 6)
    const wood = (stiff: number): THREE.MeshStandardMaterial => { const m = t.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, color: 0x8a8278, ...barkMaps })); sway(m, stiff); return m }
    const leafMat = (needles: boolean, stiff: number): THREE.MeshLambertMaterial => { // matte: no moonlit sheen on leaves seen against the sky
      const m = t.track(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, map: t.track(leafTexture(needles)), alphaTest: 0.5 }))
      sway(m, stiff, false, true); return m
    }
    const cast = tier === 'high'
    const pp = pineParts(), bp = broadParts()
    inst('pine-trunks', pp.wood, wood(0.0012), pines, cast)
    inst('pine-needles', pp.leaves, leafMat(true, 0.0012), pines, cast)
    inst('broad-trunks', bp.wood, wood(0.0016), broad, cast)
    inst('broad-leaves', bp.leaves, leafMat(false, 0.0016), broad, cast)
    // grass: the playing field, the verges round each block, and long grass in the wood
    const grass: THREE.Matrix4[] = []
    const tuft = (x: number, z: number, big: number): void => { const k = (0.6 + r() * 0.6) * big; grass.push(at(x, z, r() * 6.28, k, k * (0.7 + r() * 0.7))) }
    for (let i = 0; i < Math.round(P.grass.field * mul); i++) tuft(field.x0 + 1 + r() * (field.x1 - field.x0 - 2), field.z0 + 1 + r() * (field.z1 - field.z0 - 2), 1)
    for (let i = 0; i < Math.round(P.grass.verge * mul); i++) {
      const b = BLOCKS[Math.floor(r() * BLOCKS.length)], R = blockRect(b), sd = Math.floor(r() * 4), f = r(), d = 0.3 + r() * 1.1
      const x = sd < 2 ? R.x0 + f * (R.x1 - R.x0) : sd === 2 ? R.x0 + d : R.x1 - d
      const z = sd < 2 ? (sd === 0 ? R.z0 + d : R.z1 - d) : R.z0 + f * (R.z1 - R.z0)
      if (b.id === 'holdfast' && Math.abs(x) < 4) continue // keep the gate clear
      tuft(x, z, 0.8)
    }
    for (let i = 0; i < Math.round(P.grass.wood * mul); i++) {
      const [x, z] = inWood()
      if (Math.max(Math.abs(x), Math.abs(z)) < half + 0.5) continue
      tuft(x, z, 1.35)
    }
    const gm = t.track(new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x8a9a6a, roughness: 1, side: THREE.DoubleSide, alphaMap: t.track(bladeTexture()), alphaTest: 0.45, alphaToCoverage: true }))
    sway(gm, 0.35, true)
    inst('grass', cards(1.0, 0.85), gm, grass, false, 0.45)
    // ferns in the wood and along the field's edges
    const ferns: THREE.Matrix4[] = []
    for (let i = 0; i < Math.round(P.ferns.wood * mul); i++) { const [x, z] = inWood(); const k = 0.8 + r() * 0.7; ferns.push(at(x, z, r() * 6.28, k, k)) }
    for (let i = 0; i < Math.round(P.ferns.field * mul); i++) {
      const sd = r() < 0.5, f = r(), d = 0.6 + r() * 2.5
      const x = sd ? (r() < 0.5 ? field.x0 + d : field.x1 - d) : field.x0 + f * (field.x1 - field.x0), z = sd ? field.z0 + f * (field.z1 - field.z0) : (r() < 0.5 ? field.z0 + d : field.z1 - d)
      const k = 0.8 + r() * 0.6; ferns.push(at(x, z, r() * 6.28, k, k))
    }
    const fm = t.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, alphaMap: t.track(frondTexture()), alphaTest: 0.45 }))
    sway(fm, 0.5, true)
    inst('ferns', fernGeo(), fm, ferns, false, 0.35)
  }

  update(dt: number): void { this.time += dt; WIND.uPlantT.value = this.time }
}
