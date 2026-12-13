// Blighthold Step 53: cloth motion. Cloaks and the skirts of surcoats and tabards hang free and move: a small Verlet
// cloth (particles, distance constraints, air drag on each triangle, legs and body as capsules) pinned to a bone.
// Ultra / High: a fine sheet; Medium: a coarse sheet of a few nodes (the cheap "spring bones" of the plan: a chain of
// a handful of springs per column) drawn as a smooth upsampled surface; Low: none (the kit's skirt follows the legs).
// At most `near` pieces near the camera move; the rest hold their last shape. Wind comes from the weather (`windAt`).
// The sheet is drawn in world space (a mesh under the figure's root with an identity world matrix), so the solver's
// positions go straight to the graphics card.
import * as THREE from 'three'
import type { Tracker } from './memory.ts'
import type { TierName } from './tiers.ts'
import { TextureSets, texTierFor } from './textures.ts'
import { FABRICS } from './fabric.ts'

export type ClothKind = 'cloak' | 'skirt'
export type ClothTier = 'none' | 'coarse' | 'fine' | 'ultra'

/** Tuning. Lengths in m (for a 1.786 m figure, scaled by height), times in s. */
export const CLOTH_SIM = {
  tiers: { low: 'none', medium: 'coarse', high: 'fine', ultra: 'ultra' } as Record<TierName, ClothTier>,
  /** fixed solver step and the most steps per frame (a slow frame drops time rather than spiral) */
  step: 1 / 60, maxSteps: 3,
  /** constraint passes per step */
  iterations: { coarse: 3, fine: 4, ultra: 6 } as Record<Exclude<ClothTier, 'none'>, number>,
  /** velocity kept per step (air and cloth friction), gravity (m/s²) */
  damping: 0.988, gravity: 9.81,
  /** air drag: 0.5 × air density × drag coefficient (per m² of cloth, per (m/s)²), and cloth mass per m² (kg) */
  airDrag: 0.5 * 1.2 * 1.1, density: { cloak: 0.45, skirt: 0.35 } as Record<ClothKind, number>,
  /** bend constraints (every other node) are this stiff, shear this stiff (1 = like the stretch ones) */
  bend: 0.25, shear: 0.6,
  /** tethers may stretch this share past a particle's rest distance from its pin */
  tetherSlack: 0.01,
  /** at most this many pieces move, nearest the camera first, within this distance */
  near: 3, nearDist: 14,
  /** a pin jumping further than this in a frame (a teleport) puts the cloth back at rest */
  teleport: 1,
  /** grids (columns × rows) for the solver; coarse sheets are drawn at the fine grid */
  grid: {
    cloak: { coarse: [5, 6], fine: [9, 14], ultra: [13, 20] },
    skirt: { coarse: [10, 3], fine: [20, 6], ultra: [28, 8] },
  } as Record<ClothKind, Record<Exclude<ClothTier, 'none'>, [number, number]>>,
  /** the cloak: hung across the back at this height (share of H), shoulder share used, out from the back (m),
   *  how far it wraps forward at the shoulders (m), down to this height, flare at the hem (× width), drape back (m) */
  cloak: { top: 0.815, shoulder: 1.2, out: 0.065, wrap: 0.11, bottom: 0.17, flare: 1.45, drape: 0.07, tint: 0x2c2a2b, tile: 0.27 },
  /** the skirt: out from the hip (m; just inside the surcoat's body, which overlaps its top), flare at the hem (× radius) */
  skirt: { out: 0.024, flare: 1.32 },
  /** collision: leg capsule radii (thigh, calf), torso pad over the measured skin depth (m: clears the kit's layers) */
  legR: [0.085, 0.062] as [number, number], torsoPad: 0.055,
  /** wind from the weather: speed (m/s), heading (rad, 0 = +x), gusts (share of speed) and how fast they come */
  wind: { speed: 2.2, heading: 0.9, gust: 0.6, gustHz: 0.11 },
}

export function clothTier(tier: TierName): ClothTier { return CLOTH_SIM.tiers[tier] ?? 'none' }

/** The weather's wind at time t (s): a steady breeze with slow gusts that also swing its heading a little. */
export function windAt(t: number, o = CLOTH_SIM.wind): [number, number, number] {
  const g = 1 + o.gust * 0.5 * (Math.sin(t * o.gustHz * 6.283) + 0.6 * Math.sin(t * o.gustHz * 2.71 * 6.283 + 1.3))
  const hd = o.heading + 0.25 * Math.sin(t * o.gustHz * 1.3 * 6.283 + 0.4)
  const s = Math.max(0, o.speed * g)
  return [Math.cos(hd) * s, 0, Math.sin(hd) * s]
}

// ---- the solver (plain arrays; no three.js, so it tests in node)

/** Constraints and triangles of a cols × rows grid (row 0 on top; `wrap` joins the last column to the first). */
export function gridTopology(cols: number, rows: number, wrap: boolean, o = CLOTH_SIM): { cons: number[]; stiff: number[]; tris: number[] } {
  const cons: number[] = [], stiff: number[] = [], tris: number[] = []
  const id = (c: number, r: number) => r * cols + ((c + cols) % cols)
  const cw = wrap ? cols : cols - 1
  const add = (a: number, b: number, k: number) => { cons.push(a, b); stiff.push(k) }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (c < cw) add(id(c, r), id(c + 1, r), 1)
    if (r < rows - 1) add(id(c, r), id(c, r + 1), 1)
    if (c < cw && r < rows - 1) { add(id(c, r), id(c + 1, r + 1), o.shear); add(id(c + 1, r), id(c, r + 1), o.shear) }
    if ((wrap ? cols > 4 : c < cols - 2)) add(id(c, r), id(c + 2, r), o.bend)
    if (r < rows - 2) add(id(c, r), id(c, r + 2), o.bend)
  }
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cw; c++) {
    const a = id(c, r), b = id(c + 1, r), d = id(c, r + 1), e = id(c + 1, r + 1)
    tris.push(a, d, b, b, d, e)
  }
  return { cons, stiff, tris }
}

export interface StepOpts { gravity: number; damping: number; iterations: number; wind: ArrayLike<number>; airDrag: number; floor: number }

export class ClothSim {
  readonly n: number
  readonly p: Float32Array; readonly q: Float32Array
  readonly w: Float32Array // 0 = pinned
  readonly cons: Uint32Array; readonly rest: Float32Array; readonly stiff: Float32Array
  readonly tris: Uint32Array
  /** capsules: ax ay az bx by bz r (world) */
  caps = new Float32Array(0)
  readonly mass: number
  /** tethers: each free particle stays within its rest distance of its nearest pin (stops the sag of long sheets) */
  tetherPin = new Uint32Array(0); tetherLen = new Float32Array(0)
  constructor(pos: Float32Array, pinned: ArrayLike<number>, cons: number[], stiff: number[], tris: number[], density: number) {
    this.n = pos.length / 3
    this.p = pos.slice(); this.q = pos.slice()
    this.w = new Float32Array(this.n).fill(1)
    for (let i = 0; i < pinned.length; i++) this.w[pinned[i]] = 0
    this.cons = Uint32Array.from(cons); this.stiff = Float32Array.from(stiff)
    this.rest = new Float32Array(cons.length / 2)
    this.tris = Uint32Array.from(tris)
    this.resetRest()
    let area = 0
    for (let t = 0; t < tris.length; t += 3) area += this.triArea(tris[t], tris[t + 1], tris[t + 2])
    this.mass = Math.max(1e-4, density * area / this.n)
  }
  /** rest lengths from the current positions */
  resetRest(): void {
    const p = this.p
    for (let k = 0; k < this.rest.length; k++) {
      const a = this.cons[k * 2] * 3, b = this.cons[k * 2 + 1] * 3
      this.rest[k] = Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2])
    }
    const pins: number[] = []
    for (let i = 0; i < this.n; i++) if (!this.w[i]) pins.push(i)
    this.tetherPin = new Uint32Array(this.n); this.tetherLen = new Float32Array(this.n)
    for (let i = 0; i < this.n; i++) {
      let best = Infinity, bi = i
      for (const j of pins) { const d = Math.hypot(p[i * 3] - p[j * 3], p[i * 3 + 1] - p[j * 3 + 1], p[i * 3 + 2] - p[j * 3 + 2]); if (d < best) { best = d; bi = j } }
      this.tetherPin[i] = bi; this.tetherLen[i] = pins.length ? best * (1 + CLOTH_SIM.tetherSlack) : Infinity
    }
  }
  private triArea(a: number, b: number, c: number): number {
    const p = this.p; a *= 3; b *= 3; c *= 3
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2]
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]
    return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
  }
  /** put a pinned particle (moves it; its velocity follows) */
  pin(i: number, x: number, y: number, z: number): void {
    const k = i * 3
    this.q[k] = this.p[k]; this.q[k + 1] = this.p[k + 1]; this.q[k + 2] = this.p[k + 2]
    this.p[k] = x; this.p[k + 1] = y; this.p[k + 2] = z
  }
  /** move everything by d (keeps velocities) */
  shift(dx: number, dy: number, dz: number): void {
    for (let k = 0; k < this.p.length; k += 3) { this.p[k] += dx; this.p[k + 1] += dy; this.p[k + 2] += dz; this.q[k] += dx; this.q[k + 1] += dy; this.q[k + 2] += dz }
  }
  step(h: number, o: StepOpts): void {
    const { p, q, w, n } = this
    const acc = new Float32Array(n * 3) // small; reused would be faster but this is ~1 kB
    // air: each triangle feels the wind relative to its own motion, along its normal (drag ∝ speed²)
    const T = this.tris, wx = o.wind[0], wy = o.wind[1], wz = o.wind[2], inv = 1 / (3 * this.mass)
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2]
      const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
      const n2 = Math.hypot(nx, ny, nz)
      if (n2 < 1e-12) continue
      const area = n2 / 2
      nx /= n2; ny /= n2; nz /= n2
      const ih = 1 / (3 * h)
      const rx = wx - (p[a] - q[a] + p[b] - q[b] + p[c] - q[c]) * ih
      const ry = wy - (p[a + 1] - q[a + 1] + p[b + 1] - q[b + 1] + p[c + 1] - q[c + 1]) * ih
      const rz = wz - (p[a + 2] - q[a + 2] + p[b + 2] - q[b + 2] + p[c + 2] - q[c + 2]) * ih
      const vn = rx * nx + ry * ny + rz * nz
      const f = o.airDrag * vn * Math.abs(vn) * area * inv
      for (const k of [a, b, c]) { acc[k] += f * nx; acc[k + 1] += f * ny; acc[k + 2] += f * nz }
    }
    // Verlet
    const h2 = h * h
    for (let i = 0; i < n; i++) {
      if (!w[i]) continue
      const k = i * 3
      for (let d = 0; d < 3; d++) {
        const x = p[k + d]
        p[k + d] = x + (x - q[k + d]) * o.damping + (acc[k + d] - (d === 1 ? o.gravity : 0)) * h2
        q[k + d] = x
      }
    }
    // constraints, then collisions (and again: the last word is the bodies')
    const C = this.cons, R = this.rest, S = this.stiff
    for (let it = 0; it < o.iterations; it++) {
      for (let k = 0; k < R.length; k++) {
        const ia = C[k * 2], ib = C[k * 2 + 1], wa = w[ia], wb = w[ib], ws = wa + wb
        if (!ws) continue
        const a = ia * 3, b = ib * 3
        const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2]
        const d = Math.hypot(dx, dy, dz)
        if (d < 1e-9) continue
        const s = S[k] * (d - R[k]) / (d * ws)
        p[a] += dx * s * wa; p[a + 1] += dy * s * wa; p[a + 2] += dz * s * wa
        p[b] -= dx * s * wb; p[b + 1] -= dy * s * wb; p[b + 2] -= dz * s * wb
      }
      this.tether()
      this.collide(o.floor)
    }
  }
  private tether(): void {
    const { p, w, tetherPin: P, tetherLen: L } = this
    for (let i = 0; i < this.n; i++) {
      if (!w[i]) continue
      const a = i * 3, b = P[i] * 3
      const dx = p[a] - p[b], dy = p[a + 1] - p[b + 1], dz = p[a + 2] - p[b + 2]
      const d = Math.hypot(dx, dy, dz)
      if (d <= L[i]) continue
      const s = L[i] / d
      p[a] = p[b] + dx * s; p[a + 1] = p[b + 1] + dy * s; p[a + 2] = p[b + 2] + dz * s
    }
  }
  /** push free particles out of the capsules and above the floor */
  collide(floor: number): void {
    const { p, w, caps } = this
    for (let i = 0; i < this.n; i++) {
      if (!w[i]) continue
      const k = i * 3
      for (let c = 0; c < caps.length; c += 7) {
        const ax = caps[c], ay = caps[c + 1], az = caps[c + 2]
        const ex = caps[c + 3] - ax, ey = caps[c + 4] - ay, ez = caps[c + 5] - az, r = caps[c + 6]
        const ee = ex * ex + ey * ey + ez * ez
        let t = ee > 0 ? ((p[k] - ax) * ex + (p[k + 1] - ay) * ey + (p[k + 2] - az) * ez) / ee : 0
        t = t < 0 ? 0 : t > 1 ? 1 : t
        const dx = p[k] - (ax + ex * t), dy = p[k + 1] - (ay + ey * t), dz = p[k + 2] - (az + ez * t)
        const d2 = dx * dx + dy * dy + dz * dz
        if (d2 >= r * r || d2 < 1e-12) continue
        const s = r / Math.sqrt(d2) - 1
        p[k] += dx * s; p[k + 1] += dy * s; p[k + 2] += dz * s
      }
      if (p[k + 1] < floor) p[k + 1] = floor
    }
  }
}

/** Bilinear upsample of a cols × rows grid of points to ocols × orows (wrapping columns for a tube). */
export function upsampleGrid(src: ArrayLike<number>, cols: number, rows: number, wrap: boolean, out: Float32Array, ocols: number, orows: number): void {
  for (let r = 0; r < orows; r++) {
    const fr = (r / (orows - 1)) * (rows - 1), r0 = Math.min(rows - 2, Math.floor(fr)), tr = fr - r0
    for (let c = 0; c < ocols; c++) {
      const fc = wrap ? (c / ocols) * cols : (c / (ocols - 1)) * (cols - 1)
      const c0 = Math.min(wrap ? cols - 1 : cols - 2, Math.floor(fc)), tc = fc - c0, c1 = wrap ? (c0 + 1) % cols : c0 + 1
      const o = (r * ocols + c) * 3
      for (let d = 0; d < 3; d++) {
        const a = src[(r0 * cols + c0) * 3 + d], b = src[(r0 * cols + c1) * 3 + d]
        const e = src[((r0 + 1) * cols + c0) * 3 + d], f = src[((r0 + 1) * cols + c1) * 3 + d]
        out[o + d] = (a + (b - a) * tc) * (1 - tr) + (e + (f - e) * tc) * tr
      }
    }
  }
}

// ---- rigs on a figure

type Anchor = { bone: THREE.Bone; local: THREE.Vector3 }

/** A bind-space point carried by a bone (world = bone × boneInverse × p). */
function anchor(sk: THREE.Skeleton, name: string, p: THREE.Vector3): Anchor | null {
  const i = sk.bones.findIndex((b) => b.name === name)
  if (i < 0) return null
  return { bone: sk.bones[i], local: p.clone().applyMatrix4(sk.boneInverses[i]) }
}
function bindPos(sk: THREE.Skeleton, name: string): THREE.Vector3 | null {
  const i = sk.bones.findIndex((b) => b.name === name)
  return i < 0 ? null : new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[i].clone().invert())
}
const tmp = new THREE.Vector3()
function world(a: Anchor, out = tmp): THREE.Vector3 { return out.copy(a.local).applyMatrix4(a.bone.matrixWorld) }

/** One hanging piece on one figure. */
export class ClothRig {
  readonly mesh: THREE.Mesh
  readonly sim: ClothSim
  private readonly pins: { i: number; a: Anchor; from: THREE.Vector3; to: THREE.Vector3 }[] = []
  private readonly caps: { a: Anchor; b: Anchor; r: number }[] = []
  private readonly restAnchors: Anchor[] // where each particle sits at rest (carried by its pin bone)
  private readonly draw: { cols: number; rows: number; ocols: number; orows: number; wrap: boolean } | null
  private readonly pos: THREE.BufferAttribute
  private acc = 0; private started = false
  readonly owner: THREE.Object3D
  readonly kind: ClothKind
  constructor(o: {
    kind: ClothKind; owner: THREE.Object3D; sk: THREE.Skeleton; bind: Float32Array; cols: number; rows: number; wrap: boolean
    pinRow: string; restBone: string; caps: { a: [string, THREE.Vector3]; b: [string, THREE.Vector3]; r: number }[]
    drawGrid: [number, number] | null; material: THREE.Material; colors?: Float32Array; uvs: Float32Array; t: Tracker
  }) {
    this.kind = o.kind; this.owner = o.owner
    const { cols, rows, wrap } = o
    const top = Array.from({ length: cols }, (_, c) => c)
    const topo = gridTopology(cols, rows, wrap)
    this.sim = new ClothSim(o.bind, top, topo.cons, topo.stiff, topo.tris, CLOTH_SIM.density[o.kind])
    this.restAnchors = []
    for (let i = 0; i < cols * rows; i++) this.restAnchors.push(anchor(o.sk, o.restBone, new THREE.Vector3().fromArray(o.bind, i * 3))!)
    for (const i of top) this.pins.push({ i, a: anchor(o.sk, o.pinRow, new THREE.Vector3().fromArray(o.bind, i * 3))!, from: new THREE.Vector3(), to: new THREE.Vector3() })
    for (const c of o.caps) {
      const a = anchor(o.sk, c.a[0], c.a[1]), b = anchor(o.sk, c.b[0], c.b[1])
      if (a && b) this.caps.push({ a, b, r: c.r })
    }
    this.sim.caps = new Float32Array(this.caps.length * 7)
    // the drawn surface: the solver's own grid, or a finer one sampled from it
    const [ocols, orows] = o.drawGrid ?? [cols, rows]
    this.draw = o.drawGrid ? { cols, rows, ocols, orows, wrap } : null
    const g = new THREE.BufferGeometry()
    this.pos = new THREE.BufferAttribute(new Float32Array(ocols * orows * 3), 3)
    this.pos.setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('position', this.pos)
    g.setAttribute('uv', new THREE.BufferAttribute(o.uvs, 2))
    if (o.colors) g.setAttribute('color', new THREE.BufferAttribute(o.colors, 3))
    g.setIndex(gridTopology(ocols, orows, wrap).tris)
    o.t.track(g)
    this.mesh = new THREE.Mesh(g, o.material)
    this.mesh.name = 'bf_cloth_' + o.kind
    this.mesh.matrixAutoUpdate = false; this.mesh.matrixWorldAutoUpdate = false // positions are world space
    g.boundingSphere = new THREE.Sphere() // kept round the solver's points (world space) each upload
    this.mesh.castShadow = true; this.mesh.receiveShadow = true
    o.owner.add(this.mesh)
  }
  /** back to rest round the bones as they are now */
  reset(): void {
    const { p, q } = this.sim
    for (let i = 0; i < this.restAnchors.length; i++) { world(this.restAnchors[i]); p[i * 3] = q[i * 3] = tmp.x; p[i * 3 + 1] = q[i * 3 + 1] = tmp.y; p[i * 3 + 2] = q[i * 3 + 2] = tmp.z }
    this.sim.resetRest()
    for (const pin of this.pins) world(pin.a, pin.to)
    this.started = true
  }
  /** advance by dt with the given wind (world m/s); the figure's bones must be posed and their world matrices current */
  update(dt: number, wind: ArrayLike<number>, floor: number, iterations: number): void {
    if (!this.started) this.reset()
    let jump = 0
    for (const pin of this.pins) { pin.from.copy(pin.to); world(pin.a, pin.to); jump = Math.max(jump, pin.from.distanceTo(pin.to)) }
    if (jump > CLOTH_SIM.teleport) { this.reset(); this.upload(); return }
    const caps = this.sim.caps
    this.caps.forEach((c, k) => { world(c.a); caps.set([tmp.x, tmp.y, tmp.z], k * 7); world(c.b); caps.set([tmp.x, tmp.y, tmp.z, c.r], k * 7 + 3) })
    const h = CLOTH_SIM.step
    this.acc = Math.min(this.acc + dt, h * CLOTH_SIM.maxSteps)
    const steps = Math.floor(this.acc / h)
    this.acc -= steps * h
    const opts: StepOpts = { gravity: CLOTH_SIM.gravity, damping: CLOTH_SIM.damping, iterations, wind, airDrag: CLOTH_SIM.airDrag, floor }
    for (let s = 1; s <= steps; s++) {
      const f = s / steps
      for (const pin of this.pins) { tmp.lerpVectors(pin.from, pin.to, f); this.sim.pin(pin.i, tmp.x, tmp.y, tmp.z) }
      this.sim.step(h, opts)
    }
    if (steps) this.upload()
  }
  private upload(): void {
    const out = this.pos.array as Float32Array
    if (this.draw) upsampleGrid(this.sim.p, this.draw.cols, this.draw.rows, this.draw.wrap, out, this.draw.ocols, this.draw.orows)
    else out.set(this.sim.p)
    this.pos.needsUpdate = true
    this.mesh.geometry.computeVertexNormals()
    const p = this.sim.p, bs = this.mesh.geometry.boundingSphere!
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity
    for (let i = 0; i < p.length; i += 3) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); z0 = Math.min(z0, p[i + 2]); z1 = Math.max(z1, p[i + 2]) }
    bs.center.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); bs.radius = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 0.02
  }
}

/** uvs in metres / tile over a grid laid out from bind positions (across = arc length of the top row, down = row drop) */
function gridUvs(bind: Float32Array, cols: number, rows: number, ocols: number, orows: number, wrap: boolean, tile: number): Float32Array {
  let across = 0
  for (let c = 0; c < (wrap ? cols : cols - 1); c++) {
    const a = c * 3, b = ((c + 1) % cols) * 3
    across += Math.hypot(bind[a] - bind[b], bind[a + 2] - bind[b + 2])
  }
  const down = Math.abs(bind[1] - bind[((rows - 1) * cols) * 3 + 1])
  const uv = new Float32Array(ocols * orows * 2)
  for (let r = 0; r < orows; r++) for (let c = 0; c < ocols; c++) {
    uv[(r * ocols + c) * 2] = (c / (wrap ? ocols : ocols - 1)) * across / tile
    uv[(r * ocols + c) * 2 + 1] = 1 - (r / (orows - 1)) * down / tile
  }
  return uv
}

/** The hanging cloth's material: the fabric scan in uv space, colour per vertex (the livery's two pales). */
export async function hangingMaterial(t: Tracker, sets: TextureSets, tier: TierName, tint: number | null): Promise<THREE.MeshStandardMaterial> {
  const m = await sets.load('fab_wool', texTierFor(tier))
  return t.track(new THREE.MeshStandardMaterial({
    name: 'bf_cloth_hang', color: tint === null ? 0xffffff : new THREE.Color(tint).multiplyScalar(2), vertexColors: tint === null,
    map: m.col, normalMap: m.nrm, roughnessMap: m.orm, aoMap: m.orm, roughness: 1, metalness: 0, side: THREE.DoubleSide,
  }))
}

/** Who wears a cloak (bench loadout names of kitfit.ts; in play the knight). */
export const CLOTH_WEAR: Record<string, ClothKind[]> = { knight: ['cloak'], watch_captain: ['cloak'] }
/** The knight's surcoat madder (kit.ts's livery) for his free skirt; his cloak is dark wool (`CLOTH_SIM.cloak.tint`). */
export const KNIGHT_CLOTH = 0x7a2a20

/** A figure's measure for hanging cloth: floor and height in bind space, its skeleton, and the bind-space box of its
 *  body vertices in a height band (shares of H) on bones matching `bones`. kitfit.ts's `KitFit` is one too. */
export interface ClothFit {
  lo: number; H: number; skeleton: THREE.Skeleton
  band(h0: number, h1: number, bones: RegExp): { x0: number; x1: number; z0: number; z1: number; n: number }
}

/** Measure a dressed or bare figure from its skinned body meshes (skin, outfit and any skinned kit layers on them). */
export function measureFit(root: THREE.Object3D): ClothFit | null {
  root.updateMatrixWorld(true)
  const pts: { x: number; y: number; z: number; bone: string }[] = []
  let sk: THREE.Skeleton | null = null
  const v = new THREE.Vector3()
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh || !m.visible || /^(bf_cloth|kit_)/.test(m.name)) return // the body, not hung or rigid pieces
    const g = m.geometry, P = g.getAttribute('position'), si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight')
    if (!P || !si || !sw || P.count < 500) return // the body, not eyes or teeth
    sk ??= m.skeleton
    if (m.skeleton.bones[0] !== sk.bones[0]) return // each mesh has its own Skeleton object over the same bones
    for (let i = 0; i < P.count; i += 2) {
      v.fromBufferAttribute(P, i).applyMatrix4(m.bindMatrix)
      let bk = 0, bw = -1
      for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > bw) { bw = sw.getComponent(i, k); bk = si.getComponent(i, k) }
      pts.push({ x: v.x, y: v.y, z: v.z, bone: m.skeleton.bones[bk]?.name ?? '' })
    }
  })
  if (!sk || !pts.length) return null
  let lo = Infinity, hi = -Infinity
  for (const p of pts) { lo = Math.min(lo, p.y); hi = Math.max(hi, p.y) }
  const H = hi - lo
  return {
    lo, H, skeleton: sk,
    band(h0, h1, bones) {
      const o = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, n: 0 }
      for (const p of pts) {
        const h = (p.y - lo) / H
        if (h < h0 || h > h1 || !bones.test(p.bone)) continue
        o.x0 = Math.min(o.x0, p.x); o.x1 = Math.max(o.x1, p.x); o.z0 = Math.min(o.z0, p.z); o.z1 = Math.max(o.z1, p.z); o.n++
      }
      return o
    },
  }
}

/** A surcoat skirt from just below the pelvis bone to just above the knees (shares of H), like kit.ts's split skirt. */
export function skirtSpan(fit: ClothFit): { top: number; bottom: number } {
  const y = (n: string) => bindPos(fit.skeleton, n)?.y
  const pel = y('pelvis'), kl = y('calf_l'), kr = y('calf_r')
  if (pel === undefined || kl === undefined || kr === undefined) return { top: 0.52, bottom: 0.3 }
  return { top: (pel + 0.01 - fit.lo) / fit.H, bottom: ((kl + kr) / 2 + 0.06 - fit.lo) / fit.H }
}

/** Hang a figure's cloth: a cloak, and a free skirt from `skirt.top` to `skirt.bottom` (shares of H) in one colour
 *  (`tint`) or two pales (`pale` = [wearer's right, left]). */
export async function hangCloth(root: THREE.Object3D, fit: ClothFit, o: { cloak: boolean; skirt?: { top: number; bottom: number } | null; tint?: number; pale?: [number, number] }, tier: TierName, t: Tracker, sets: TextureSets): Promise<ClothRig[]> {
  const ct = clothTier(tier)
  if (ct === 'none') return []
  const rigs: ClothRig[] = []
  const sk = fit.skeleton, H = fit.H, lo = fit.lo, s = H / 1.786
  const coarse = ct === 'coarse'
  // collision bodies: legs (thigh to calf, calf to foot) and the torso (two capsules side by side, measured depth)
  const caps: { a: [string, THREE.Vector3]; b: [string, THREE.Vector3]; r: number }[] = []
  for (const side of ['l', 'r']) {
    const th = bindPos(sk, 'thigh_' + side), ca = bindPos(sk, 'calf_' + side), fo = bindPos(sk, 'foot_' + side)
    if (th && ca) caps.push({ a: ['thigh_' + side, th], b: ['calf_' + side, ca], r: CLOTH_SIM.legR[0] * s })
    if (ca && fo) caps.push({ a: ['calf_' + side, ca], b: ['foot_' + side, fo], r: CLOTH_SIM.legR[1] * s })
  }
  const hips = fit.band(0.5, 0.56, /^(pelvis|spine_01|thigh_[lr])$/), chest = fit.band(0.68, 0.76, /^spine_0[23]$/)
  /** two capsules side by side filling a body band of the given box, from y0 to y1, padded */
  const pair = (b: typeof hips, a: [string, number], e: [string, number], pad: number) => {
    const cz = (b.z0 + b.z1) / 2, r = (b.z1 - b.z0) / 2 + pad, cx = (b.x0 + b.x1) / 2, dx = Math.max(0, (b.x1 - b.x0) / 2 + pad - r)
    for (const sx of [-dx, dx]) caps.push({ a: [a[0], new THREE.Vector3(cx + sx, lo + a[1] * H, cz)], b: [e[0], new THREE.Vector3(cx + sx, lo + e[1] * H, cz)], r })
  }
  const legs = caps.length
  if (chest.n) pair(chest, ['spine_01', 0.6], ['spine_03', 0.78], CLOTH_SIM.torsoPad * s)
  // the cloak drapes over the hips and the skirt (cloth does not collide with cloth: the skirt's flare is in the pad)
  const skirtOut = (CLOTH_SIM.skirt.out + 0.03) * s
  if (hips.n) pair(hips, ['pelvis', o.skirt ? o.skirt.bottom + 0.06 : 0.42], ['spine_01', 0.6], o.skirt ? skirtOut + 0.25 * (CLOTH_SIM.skirt.flare - 1) * (hips.z1 - hips.z0) : CLOTH_SIM.torsoPad * s)
  // the skirt: a tube from the hip ring down to the old hem, flaring
  if (o.skirt && hips.n) {
    const [cols, rows] = CLOTH_SIM.grid.skirt[ct]
    const draw: [number, number] = coarse ? CLOTH_SIM.grid.skirt.fine : [cols, rows]
    const cx = (hips.x0 + hips.x1) / 2, cz = (hips.z0 + hips.z1) / 2
    const rx = (hips.x1 - hips.x0) / 2 + CLOTH_SIM.skirt.out * s, rz = (hips.z1 - hips.z0) / 2 + CLOTH_SIM.skirt.out * s
    const y0 = lo + o.skirt.top * H, y1 = lo + o.skirt.bottom * H
    const bind = new Float32Array(cols * rows * 3)
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const f = r / (rows - 1), a = (c / cols) * Math.PI * 2, fl = 1 + (CLOTH_SIM.skirt.flare - 1) * f
      bind.set([cx + Math.sin(a) * rx * fl, y0 + (y1 - y0) * f, cz + Math.cos(a) * rz * fl], (r * cols + c) * 3)
    }
    // one colour, or the two pales: wearer's right (x < centre) and left (×2 like the kit's)
    const pale = o.pale ?? [o.tint ?? 0xb9ad94, o.tint ?? 0xb9ad94]
    const colors = new Float32Array(draw[0] * draw[1] * 3)
    const R = new THREE.Color(pale[0]).multiplyScalar(2), L = new THREE.Color(pale[1]).multiplyScalar(2)
    for (let r = 0; r < draw[1]; r++) for (let c = 0; c < draw[0]; c++) colors.set((Math.sin((c / draw[0]) * Math.PI * 2) < 0 ? R : L).toArray(), (r * draw[0] + c) * 3)
    const mat = await hangingMaterial(t, sets, tier, null)
    rigs.push(new ClothRig({
      kind: 'skirt', owner: root, sk, bind, cols, rows, wrap: true, pinRow: 'pelvis', restBone: 'pelvis', caps: caps.slice(0, legs),
      drawGrid: coarse ? draw : null, material: mat, colors, uvs: gridUvs(bind, cols, rows, draw[0], draw[1], true, FABRICS.wool_broadcloth.tile), t,
    }))
  }
  // the cloak: across the back of the shoulders, wrapping a little forward, down to the calves, wider at the hem
  if (o.cloak) {
    const C = CLOTH_SIM.cloak
    const sh = fit.band(C.top - 0.03, C.top + 0.01, /^(spine_03|clavicle_[lr]|neck_01)$/)
    if (sh.n) {
      const [cols, rows] = CLOTH_SIM.grid.cloak[ct]
      const draw: [number, number] = coarse ? CLOTH_SIM.grid.cloak.fine : [cols, rows]
      const cx = (sh.x0 + sh.x1) / 2, half = ((sh.x1 - sh.x0) / 2) * C.shoulder
      const back = sh.z0 - C.out * s, y0 = lo + C.top * H, y1 = lo + C.bottom * H
      const bind = new Float32Array(cols * rows * 3)
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const f = r / (rows - 1), u = (c / (cols - 1)) * 2 - 1, w = half * (1 + (C.flare - 1) * f)
        const wrap = C.wrap * s * u * u * (1 - f) // forward at the shoulders, flat lower down
        bind.set([cx + u * w, y0 + (y1 - y0) * f, back + wrap - C.drape * s * Math.sin(f * Math.PI * 0.5)], (r * cols + c) * 3)
      }
      const mat = await hangingMaterial(t, sets, tier, C.tint)
      rigs.push(new ClothRig({
        kind: 'cloak', owner: root, sk, bind, cols, rows, wrap: false, pinRow: 'spine_03', restBone: 'spine_03', caps,
        drawGrid: coarse ? draw : null, material: mat, uvs: gridUvs(bind, cols, rows, draw[0], draw[1], false, C.tile), t,
      }))
    }
  }
  return rigs
}

/** All the hanging cloth in a scene: the nearest `near` pieces move each frame; the time spent is kept (ms, smoothed). */
export class ClothSet {
  readonly rigs: ClothRig[] = []
  ms = 0
  private readonly tier: ClothTier
  constructor(tier: TierName) { this.tier = clothTier(tier) }
  add(r: ClothRig[]): void { this.rigs.push(...r) }
  update(dt: number, cam: THREE.Vector3, wind: ArrayLike<number>, floor = 0): void {
    if (this.tier === 'none' || !this.rigs.length) return
    const t0 = performance.now()
    const it = CLOTH_SIM.iterations[this.tier]
    const live = this.rigs.filter((r) => r.owner.visible && r.owner.getWorldPosition(tmp).distanceTo(cam) < CLOTH_SIM.nearDist)
    live.sort((a, b) => a.owner.getWorldPosition(tmp).distanceToSquared(cam) - b.owner.getWorldPosition(tmp).distanceToSquared(cam))
    for (const r of live.slice(0, CLOTH_SIM.near)) r.update(dt, wind, floor, it)
    this.ms += (performance.now() - t0 - this.ms) * 0.1
  }
}
