// Faces that move (Step 41). The forge's people have no face bones; Step 38 added a jaw. Here, per living
// character, four more under the head:
//   two lid bones at the eyeballs' centres: the upper lid skin and upper lashes turn about them, so the lid slides
//   over the ball to blink (and squints / opens wide);
//   two brow bones above the eyes: the brow skin and brow hairs raise (fear), lower and pull in (effort, pain) and
//   tilt the inner end up (pain, fear).
// A blink clock (every 2-6 s, now and then a double), an expression mix (effort when swinging, pain when hit,
// fear near the dead), breathing (the chest rises; faster and the mouth opens when winded) and, on High and Ultra
// in the cold, a small puff of steam from the mouth on every breath out (one draw call for everyone).
// The dead don't blink or breathe: they get none of this.
import * as THREE from 'three'
import type { TierName } from './tiers.ts'
import type { Tracker } from './memory.ts'
import type { MouthRig } from './mouth.ts'
import { splitEyes, type EyeBall } from './eyes.ts'

// ---- tuning ----
export const FACE = {
  tiers: ['medium', 'high', 'ultra'] as TierName[],
  /** Blinks: seconds between (range), close / hold / open times, chance of a double blink and its gap. */
  blink: { every: [2, 6] as [number, number], close: 0.07, hold: 0.03, open: 0.13, double: 0.15, doubleGap: 0.12 },
  /** Upper lid: how far it reaches from the eye's centre sideways (× ball radius) and up from the lid's edge to the
   *  crease (× radius); overlap past the lower lid when shut (rad); lift off the ball while shut (m, scaled). */
  lidHalf: 1.25, lidReach: 0.95, lidOverlap: 0.13, lidLift: 0.0007,
  /** The opening search: bins across the eye, and the largest gap that counts as the opening (× radius). */
  bins: 7, gapMin: 0.2, gapMax: 1.2,
  /** Brows: the line's height above the ball's centre and its half-height (× radius); half-width sideways from the
   *  eye's centre (× radius); the bone sits this far in front of the ball's centre (× radius). */
  browUp: 1.5, browHalfH: 1.15, browHalf: 1.75, browFront: 0.75,
  /** Brow moves at full expression (m and rad, scaled): raise, lower, pull toward the nose, inner end up. */
  browRaise: 0.0045, browLower: 0.0032, browIn: 0.0018, browTilt: 0.16,
  /** Expressions: each a target for squint (share of a blink), wide (rad the lid opens past rest), brow (−1 lower ..
   *  +1 raise), tilt (inner up), pull (in), jaw (share of the mouth's opening). How fast they come and go (1/s). */
  expr: {
    effort: { squint: 0.32, wide: 0, brow: -0.7, tilt: 0, pull: 1, jaw: 0.1 },
    pain: { squint: 0.55, wide: 0, brow: -0.3, tilt: 0.9, pull: 0.7, jaw: 0.4 },
    fear: { squint: 0, wide: 0.14, brow: 1, tilt: 0.6, pull: 0.3, jaw: 0.18 },
  },
  rise: 9, fall: 2.5,
  /** Breathing: breaths per second at rest and winded; the chest's lift (rad on the upper spine) at rest / winded;
   *  the mouth opens this far breathing out when winded. Share of a breath spent in, out (the rest is a pause). */
  breath: { rate: [0.25, 0.75] as [number, number], chest: [0.012, 0.035] as [number, number], mouth: 0.35, inhale: 0.4, exhale: 0.35 },
  /** Steam (High / Ultra, cold): puffs per breath, particles in the pool, life (s), start speed (m/s), rise (m/s²),
   *  size start → end (m), opacity, and the light it takes (× the moon / sky the world passes). */
  steam: { tiers: ['high', 'ultra'] as TierName[], per: 10, pool: 200, life: 1.6, speed: 0.35, rise: 0.1, size: [0.02, 0.11] as [number, number], alpha: 0.09, gain: 1.2 },
}
// ----------------

type V3 = [number, number, number]
const sstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** Seeded random (mulberry32). */
export function frng(seed: number): () => number {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

/** The eye's opening across its width: per bin (eye-local x from −1 to 1 radius), the upper and lower lid edges
 *  (eye-local y, m): the largest gap in the skin's points in front of the ball. NaN where none was found. */
export function openingProfile(pts: V3[], e: { centre: V3; radius: number }, o = FACE): { top: number[]; bottom: number[]; front: number[] } {
  const r = e.radius, n = o.bins
  const cols: { y: number; z: number }[][] = Array.from({ length: n }, () => [])
  for (const p of pts) {
    const dx = p[0] - e.centre[0], dy = p[1] - e.centre[1], dz = p[2] - e.centre[2]
    if (dz < 0.2 * r || Math.abs(dy) > 1.3 * r) continue
    const b = Math.round(((dx / r + 1) / 2) * (n - 1))
    if (b < 0 || b >= n || Math.abs(dx / r - (b / (n - 1)) * 2 + 1) > 1 / (n - 1)) continue
    cols[b].push({ y: dy, z: dz })
  }
  const top = new Array<number>(n).fill(NaN), bottom = new Array<number>(n).fill(NaN), front = new Array<number>(n).fill(NaN)
  cols.forEach((c, b) => {
    c.sort((a, q) => a.y - q.y)
    let best = 0
    for (let i = 1; i < c.length; i++) {
      const g = c[i].y - c[i - 1].y
      const mid = (c[i].y + c[i - 1].y) / 2
      if (g < o.gapMin * r || g > o.gapMax * r || Math.abs(mid) > 0.6 * r) continue
      if (g > best) { best = g; top[b] = c[i].y; bottom[b] = c[i - 1].y; front[b] = Math.max(c[i].z, c[i - 1].z) }
    }
  })
  return { top, bottom, front }
}

/** Fill NaN gaps by the nearest known values; all NaN → the fallback. */
export function fillLine(a: number[], fallback: number): number[] {
  const known = a.map((v, i) => (Number.isNaN(v) ? -1 : i)).filter((i) => i >= 0)
  if (!known.length) return a.map(() => fallback)
  return a.map((v, i) => {
    if (!Number.isNaN(v)) return v
    const l = known.filter((j) => j < i).pop(), r = known.find((j) => j > i)
    return l === undefined ? a[r!] : r === undefined ? a[l] : a[l] + (a[r] - a[l]) * ((i - l) / (r - l))
  })
}

/** A smooth line through the known bins: a least-squares parabola over bin position (needs 3 known; else filled). */
export function smoothLine(a: number[], fallback: number): number[] {
  const known = a.map((v, i) => [i / (a.length - 1) * 2 - 1, v]).filter(([, v]) => !Number.isNaN(v))
  if (known.length < 3) return fillLine(a, fallback)
  const M = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]
  for (const [x, y] of known) { const r = [1, x, x * x]; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) M[i][j] += r[i] * r[j]; M[i][3] += r[i] * y } }
  for (let c = 0; c < 3; c++) {
    let p = c
    for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    ;[M[c], M[p]] = [M[p], M[c]]
    if (Math.abs(M[c][c]) < 1e-18) return fillLine(a, fallback)
    for (let r = 0; r < 3; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k] }
  }
  const k = [M[0][3] / M[0][0], M[1][3] / M[1][1], M[2][3] / M[2][2]]
  return a.map((_, i) => { const x = i / (a.length - 1) * 2 - 1; return k[0] + k[1] * x + k[2] * x * x })
}

/** Sample a bin line at eye-local x (m). */
export function lineAt(line: number[], dx: number, r: number): number {
  const f = Math.max(0, Math.min(line.length - 1, ((dx / r + 1) / 2) * (line.length - 1)))
  const i = Math.min(line.length - 2, Math.floor(f))
  return line[i] + (line[i + 1] - line[i]) * (f - i)
}

/** How much a point (eye-local offset, m) moves with the upper lid: 1 at the lid's edge, to 0 at the crease and past
 *  the corners; 0 below the edge and behind the ball's front. */
export function lidWeight(d: V3, r: number, L: { top: number[]; bottom: number[]; front: number[] }, closeAngle: number, o = FACE): number {
  if (d[2] < 0.15 * r) return 0
  const edge = lineAt(L.top, d[0], r)
  const up = d[1] - edge
  if (up < -0.0004) return 0
  const lat = 1 - sstep(0.75, 1, Math.abs(d[0]) / (o.lidHalf * r))
  const vert = 1 - sstep(0.25 * o.lidReach * r, o.lidReach * r, up)
  // each column turns only as far as its own opening needs (it narrows to nothing at the corners)
  const f = lineAt(L.front, d[0], r)
  const need = Math.atan2(edge, f) - Math.atan2(lineAt(L.bottom, d[0], r), f) + o.lidOverlap
  return lat * vert * Math.max(0, Math.min(1, need / closeAngle))
}

/** How much a point (offset from the ball's centre, m; `inward` = its x toward the nose) moves with the brow. */
export function browWeight(d: V3, inward: number, r: number, o = FACE): number {
  if (d[2] < 0) return 0
  const y = (d[1] - o.browUp * r) / (o.browHalfH * r)
  const vert = Math.max(0, 1 - y * y)
  const out = -inward // outward from the eye's centre
  const lat = inward > 0 ? 1 - sstep(0.9 * r, 1.6 * r, inward) : 1 - sstep(0.75 * o.browHalf * r, o.browHalf * r, out)
  return Math.min(1, vert * vert * (3 - 2 * vert) * lat * 1.15)
}

/** The blink clock: closure 0..1 (fast down, slower up), every 2-6 s, sometimes twice. `now()` forces one. */
export class Blinker {
  private wait: number
  private t = -1
  private again = false
  private rnd: () => number
  private o: typeof FACE
  constructor(rnd: () => number, o = FACE) { this.rnd = rnd; this.o = o; this.wait = this.gap() * this.rnd() }
  private gap(): number { const [a, b] = this.o.blink.every; return a + (b - a) * this.rnd() }
  now(): void { if (this.t < 0) this.t = 0 }
  update(dt: number): number {
    const B = this.o.blink
    if (this.t < 0) {
      this.wait -= dt
      if (this.wait > 0) return 0
      this.t = 0
      this.again = this.rnd() < B.double
    } else this.t += dt
    const t = this.t
    let k: number
    if (t < B.close) k = (t / B.close) ** 2
    else if (t < B.close + B.hold) k = 1
    else if (t < B.close + B.hold + B.open) { const u = (t - B.close - B.hold) / B.open; k = 1 - u * (2 - u) }
    else {
      k = 0
      this.t = -1
      if (this.again) { this.again = false; this.wait = B.doubleGap } else this.wait = this.gap()
    }
    return k
  }
}

/** Breathing: phase through one breath (in, out, pause); `inhale` 0..1 (how full), and whether a breath out began. */
export class Breath {
  phase = 0
  inhale = 0
  private o: typeof FACE
  constructor(o = FACE) { this.o = o }
  update(dt: number, winded: number): { inhale: number; out: boolean; outK: number } {
    const B = this.o.breath
    const rate = B.rate[0] + (B.rate[1] - B.rate[0]) * winded
    const before = this.phase
    this.phase = (this.phase + dt * rate) % 1
    const p = this.phase
    const iE = B.inhale, oE = B.inhale + B.exhale
    this.inhale = p < iE ? sstep(0, 1, p / iE) : p < oE ? 1 - sstep(0, 1, (p - iE) / B.exhale) : 0
    const out = (before < iE && p >= iE) || (before > p && iE === 0)
    const outK = p >= iE && p < oE ? Math.sin(((p - iE) / B.exhale) * Math.PI) : 0
    return { inhale: this.inhale, out, outK }
  }
}

export interface FaceState { effort: number; pain: number; fear: number; winded: number }

/** The expression the face moves toward (each FACE.expr target weighted by its state, the strongest per channel). */
export function expression(s: FaceState, o = FACE): { squint: number; wide: number; brow: number; tilt: number; pull: number; jaw: number } {
  const out = { squint: 0, wide: 0, brow: 0, tilt: 0, pull: 0, jaw: 0 }
  for (const k of ['effort', 'pain', 'fear'] as const) {
    const w = Math.max(0, Math.min(1, s[k])), e = o.expr[k]
    out.squint = Math.max(out.squint, e.squint * w)
    out.wide = Math.max(out.wide, e.wide * w)
    out.tilt = Math.max(out.tilt, e.tilt * w)
    out.pull = Math.max(out.pull, e.pull * w)
    out.jaw = Math.max(out.jaw, e.jaw * w)
    out.brow += e.brow * w
  }
  out.brow = Math.max(-1, Math.min(1, out.brow))
  return out
}

// ---- the rig ----

/** A skinned mesh's points in the face's bind-world space, through the head: meshes of one figure can each have
 *  their own local space and their own copy of the skeleton bound elsewhere. */
function bindPoints(m: THREE.SkinnedMesh, fm: THREE.SkinnedMesh, head: THREE.Bone): Float32Array {
  const hf = fm.skeleton.boneInverses[fm.skeleton.bones.indexOf(head)].clone().invert()
  const hi = m.skeleton.bones.indexOf(head)
  const M = hi < 0 ? m.bindMatrix.clone() : hf.multiply(m.skeleton.boneInverses[hi]).multiply(m.bindMatrix)
  const P = m.geometry.getAttribute('position'), v = new THREE.Vector3(), out = new Float32Array(P.count * 3)
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(M); out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z }
  return out
}

function addBone(fm: THREE.SkinnedMesh, skins: THREE.SkinnedMesh[], head: THREE.Bone, name: string, at: THREE.Vector3): { bone: THREE.Bone; index: Map<THREE.SkinnedMesh, number> } {
  const skel = fm.skeleton
  const headBindWorld = skel.boneInverses[skel.bones.indexOf(head)].clone().invert()
  const bone = new THREE.Bone()
  bone.name = name
  // `at` is in the face's bind-world space; the bone's axes are the figure's there
  new THREE.Matrix4().multiplyMatrices(headBindWorld.invert(), new THREE.Matrix4().makeTranslation(at.x, at.y, at.z)).decompose(bone.position, bone.quaternion, bone.scale)
  head.add(bone)
  bone.updateMatrixWorld(true)
  const index = new Map<THREE.SkinnedMesh, number>()
  for (const m of skins) index.set(m, m.skeleton.bones.includes(head) ? joinBone(m.skeleton, bone, head) : -1)
  return { bone, index }
}

/** Put a bone (a child of the head) into a skeleton: its inverse is relative to that skeleton's own head inverse, so
 *  a skeleton bound in another space (a copy for the lashes, the body) still sees it at rest where the head says. */
function joinBone(sk: THREE.Skeleton, bone: THREE.Bone, head: THREE.Bone): number {
  let i = sk.bones.indexOf(bone)
  if (i >= 0) return i
  const local = new THREE.Matrix4().compose(bone.position, bone.quaternion, bone.scale)
  // copies of a skeleton share one boneInverses array: each gets its own before it grows (else one copy's new
  // inverses land at another copy's indices)
  sk.boneInverses = sk.boneInverses.slice(0, sk.bones.length)
  i = sk.bones.length
  sk.bones.push(bone); sk.boneInverses.push(local.invert().multiply(sk.boneInverses[sk.bones.indexOf(head)]))
  sk.boneMatrices = new Float32Array(sk.bones.length * 16)
  sk.boneTexture?.dispose(); sk.boneTexture = null
  return i
}

/** Move `w` (0..1) of a vertex's head weight onto bone `bi`, using a free slot (none free: left alone). */
function shiftWeight(si: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, sw: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number, headI: number, bi: number, w: number): boolean {
  let hk = -1, hw = 0
  for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === headI) { hk = k; hw = sw.getComponent(i, k) }
  if (hk < 0 || hw < 0.3) return false
  let free = -1, minW = Infinity
  for (let k = 0; k < 4; k++) if (k !== hk && sw.getComponent(i, k) < minW) { minW = sw.getComponent(i, k); free = k }
  if (free < 0 || minW > 0.04) return false
  const move = hw * Math.min(1, w)
  sw.setComponent(i, hk, hw - move + minW)
  si.setComponent(i, free, bi)
  sw.setComponent(i, free, move)
  return true
}

export interface FaceRig {
  /** Advance the face: blinks, expression, breathing; `cold` lets breath steam (when this tier has it). */
  update(dt: number, s: FaceState, cold: boolean): void
  /** A flinch: blink now (hit, a flash). */
  flinch(): void
  /** Test / picture hooks: hold the lids at a closure, an expression. */
  hold(lids: number | null, s?: FaceState): void
  lids: [THREE.Bone, THREE.Bone]
  brows: [THREE.Bone, THREE.Bone]
  /** The mouth's point, in the head bone's space (where the steam comes from) and a point ahead of it. */
  mouthLocal: THREE.Vector3; aheadLocal: THREE.Vector3
  head: THREE.Bone
  info: { closeAngle: number; lidVerts: number; browVerts: number; lashVerts: number }
}

/** Add lids and brows to a living character (Medium and up) and return its face rig, or null. Call after
 *  applyEyes (it reads the eyeballs) and applyMouth (the mouth's position and jaw, optional). */
export function applyFace(root: THREE.Object3D, tier: TierName, opts: { seed?: number; mouth?: MouthRig | null; steam?: BreathSteam | null } = {}, o = FACE): FaceRig | null {
  if (!o.tiers.includes(tier)) return null
  let face: THREE.SkinnedMesh | null = null, eyes: THREE.SkinnedMesh | null = null, lashes: THREE.SkinnedMesh | null = null, brows: THREE.SkinnedMesh | null = null
  const skins: THREE.SkinnedMesh[] = []
  root.traverse((x) => {
    const m = x as THREE.SkinnedMesh
    if (!m.isSkinnedMesh || /_lod|_far/.test(m.name)) return
    const name = (m.material as THREE.Material).name
    if (/^mh_skin/.test(name)) skins.push(m)
    if (name === 'mh_skin_face') face = m
    if (/eyes_ball|fire_eyes/.test(name) && !eyes) eyes = m
    if (name === 'fire_lashes') lashes = m
    if (name === 'fire_brows') brows = m
  })
  face ??= skins.find((m) => (m.material as THREE.Material).name === 'mh_skin') ?? null
  if (!face || !eyes) return null
  const fm = face as THREE.SkinnedMesh, em = eyes as THREE.SkinnedMesh
  if (fm.userData.bfFace) return null
  const head = fm.skeleton.bones.find((b) => /^head$/i.test(b.name))
  if (!head) return null
  const balls = splitEyes(bindPoints(em, fm, head))
  if (balls.length !== 2) return null
  balls.sort((a, b) => a.centre[0] - b.centre[0]) // [right of the figure (−x), left (+x)]
  const mx = (balls[0].centre[0] + balls[1].centre[0]) / 2
  const r = (balls[0].radius + balls[1].radius) / 2
  // the face's points near each eye, and each eye's opening
  const FP = bindPoints(fm, fm, head)
  const lines = balls.map((e: EyeBall) => {
    const near: V3[] = []
    for (let i = 0; i < FP.length / 3; i++) {
      const x = FP[i * 3], y = FP[i * 3 + 1], z = FP[i * 3 + 2]
      if (Math.abs(x - e.centre[0]) < 1.1 * r && Math.abs(y - e.centre[1]) < 1.4 * r && z > e.centre[2]) near.push([x, y, z])
    }
    const op = openingProfile(near, e, o)
    const top = smoothLine(op.top, 0.25 * r), bottom = smoothLine(op.bottom, -0.3 * r), front = smoothLine(op.front, r)
    return { e, top, bottom, front }
  })
  // how far the lid turns to shut: the middle bin's upper edge down to its lower edge (angles about x at the centre)
  const mid = Math.floor(o.bins / 2)
  const closeAngle = Math.max(...lines.map((l) => Math.atan2(l.top[mid], l.front[mid]) - Math.atan2(l.bottom[mid], l.front[mid]))) + o.lidOverlap
  // ---- bones
  const lidB = lines.map((l, k) => addBone(fm, skins, head, k ? 'bf_lid_l' : 'bf_lid_r', new THREE.Vector3(...l.e.centre)))
  const browB = lines.map((l, k) => addBone(fm, skins, head, k ? 'bf_brow_l' : 'bf_brow_r', new THREE.Vector3(l.e.centre[0], l.e.centre[1] + o.browUp * r, l.e.centre[2] + o.browFront * r)))
  // ---- weights (once per geometry: copies of a cast share it, and add the bones in the same order)
  let lidVerts = 0, browVerts = 0, lashVerts = 0
  const reweight = (m: THREE.SkinnedMesh, fn: (x: number, y: number, z: number) => { bone: number; w: number }[]) => {
    const g = m.geometry
    if (g.userData.bfFace) return
    g.userData.bfFace = true
    const headI = m.skeleton.bones.indexOf(head)
    if (headI < 0) return
    const si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight')
    if (!si || !sw) return
    const P = bindPoints(m, fm, head)
    for (let i = 0; i < P.length / 3; i++) {
      for (const { bone, w } of fn(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])) {
        if (bone < 0 || w <= 0.002) continue
        if (shiftWeight(si, sw, i, headI, bone, w)) { if (m === lashes) lashVerts++; else if (m === brows) browVerts++; else lidVerts++ }
        break
      }
    }
    si.needsUpdate = true; sw.needsUpdate = true
  }
  const sideOf = (x: number) => (x < mx ? 0 : 1)
  for (const m of skins) {
    const lidI = lidB.map((b) => b.index.get(m) ?? -1), browI = browB.map((b) => b.index.get(m) ?? -1)
    reweight(m, (x, y, z) => {
      const k = sideOf(x), L = lines[k], c = L.e.centre
      const d: V3 = [x - c[0], y - c[1], z - c[2]]
      if (Math.abs(d[0]) > 2.2 * r || Math.abs(d[1]) > 3 * r) return []
      const lw = lidWeight(d, r, L, closeAngle, o)
      if (lw > 0.002) return [{ bone: lidI[k], w: lw }]
      const inward = k ? c[0] - x : x - c[0] // toward the nose
      return [{ bone: browI[k], w: browWeight(d, inward, r, o) * sstep(0, 0.35 * r, Math.abs(x - mx)) }]
    })
  }
  if (lashes) {
    const lm = lashes as THREE.SkinnedMesh
    const lidI = lidB.map((b) => b.index.get(lm) ?? (lm.skeleton === fm.skeleton ? b.index.get(fm)! : -1))
    if (lm.skeleton !== fm.skeleton && lm.skeleton.bones.includes(head)) lidB.forEach((b, k) => { lidI[k] = joinBone(lm.skeleton, b.bone, head) })
    reweight(lm, (x, y, z) => {
      const k = sideOf(x), L = lines[k], c = L.e.centre
      const dy = y - c[1], dx = x - c[0]
      const midLine = (lineAt(L.top, dx, r) + lineAt(L.bottom, dx, r)) / 2
      return dy > midLine && z > c[2] && Math.abs(dx) < 1.6 * r ? [{ bone: lidI[k], w: 1 }] : []
    })
  }
  if (brows) {
    const bm = brows as THREE.SkinnedMesh
    const browI = browB.map((b) => b.index.get(bm) ?? (bm.skeleton === fm.skeleton ? b.index.get(fm)! : -1))
    if (bm.skeleton !== fm.skeleton && bm.skeleton.bones.includes(head)) browB.forEach((b, k) => { browI[k] = joinBone(bm.skeleton, b.bone, head) })
    reweight(bm, (x, y) => {
      const k = sideOf(x), c = lines[k].e.centre
      return y > c[1] + 0.6 * r ? [{ bone: browI[k], w: 1 }] : []
    })
  }
  fm.userData.bfFace = true
  // ---- the mouth's point for the steam, in the head bone's space
  const at = fm.userData.bfMouthAt as { slit: number; front: number } | undefined
  const eyeMid = new THREE.Vector3(mx, (balls[0].centre[1] + balls[1].centre[1]) / 2, (balls[0].centre[2] + balls[1].centre[2]) / 2)
  const s = (balls[1].centre[0] - balls[0].centre[0]) / 0.063
  // (bfMouthAt is in the face mesh's own space: its height and depth taken through the bind matrix at the midline)
  const atW = at ? new THREE.Vector3(0, at.slit, at.front).applyMatrix4(fm.bindMatrix) : null
  const mouthBind = new THREE.Vector3(mx, atW?.y ?? eyeMid.y - 0.068 * s, (atW?.z ?? eyeMid.z + 0.02 * s) + 0.006 * s)
  const toHead = fm.skeleton.boneInverses[fm.skeleton.bones.indexOf(head)].clone()
  const mouthLocal = mouthBind.clone().applyMatrix4(toHead)
  const aheadLocal = mouthBind.clone().add(new THREE.Vector3(0, -0.02, 0.1)).applyMatrix4(toHead)
  // ---- the moving parts
  const rnd = frng((opts.seed ?? 1) * 31 + 7)
  const blinker = new Blinker(rnd, o), breath = new Breath(o)
  breath.phase = rnd()
  const lidRest = lidB.map((b) => b.bone.quaternion.clone()), lidPos = lidB.map((b) => b.bone.position.clone())
  const browRest = browB.map((b) => b.bone.quaternion.clone()), browPos = browB.map((b) => b.bone.position.clone())
  const cur = { squint: 0, wide: 0, brow: 0, tilt: 0, pull: 0, jaw: 0 }
  const q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1)
  const spine = fm.skeleton.bones.find((b) => b.name === 'spine_03') ?? null
  const chest = { left: new THREE.Quaternion(), base: new THREE.Quaternion(), delta: new THREE.Quaternion(), has: false }
  let held: number | null = null, heldS: FaceState | null = null
  const ms = fm.userData.bfMouthAt ? 1 : 0
  const setLids = (k: number) => {
    lidB.forEach((b, i) => {
      b.bone.quaternion.copy(lidRest[i]).multiply(q.setFromAxisAngle(X, k * closeAngle))
      b.bone.position.copy(lidPos[i]).add(new THREE.Vector3(0, 0, Math.max(0, k) * o.lidLift * s).applyQuaternion(lidRest[i]))
    })
  }
  const rig: FaceRig = {
    lids: [lidB[0].bone, lidB[1].bone], brows: [browB[0].bone, browB[1].bone], head, mouthLocal, aheadLocal,
    info: { closeAngle, lidVerts, browVerts, lashVerts },
    flinch() { blinker.now() },
    hold(lids, st) { held = lids; heldS = st ?? null },
    update(dt, st0, cold) {
      const st = heldS ?? st0
      const want = expression(st, o)
      for (const k of Object.keys(cur) as (keyof typeof cur)[]) {
        const rate = Math.abs(want[k]) > Math.abs(cur[k]) ? o.rise : o.fall
        cur[k] += (want[k] - cur[k]) * Math.min(1, dt * rate)
      }
      const b = blinker.update(dt)
      const lid = held ?? Math.max(b, cur.squint) - cur.wide / closeAngle
      setLids(Math.max(-0.4, Math.min(1, lid)))
      browB.forEach((bb, i) => {
        const inward = i ? -1 : 1 // toward the nose in figure x
        const y = (cur.brow > 0 ? o.browRaise : o.browLower) * cur.brow * s
        bb.bone.position.copy(browPos[i]).add(new THREE.Vector3(inward * o.browIn * cur.pull * s, y, 0).applyQuaternion(browRest[i]))
        bb.bone.quaternion.copy(browRest[i]).multiply(q.setFromAxisAngle(Z, inward * o.browTilt * cur.tilt))
      })
      // breathing: the upper spine lifts the chest (on top of whatever the animation set this frame)
      const br = breath.update(dt, st.winded)
      if (spine) {
        if (chest.has && spine.quaternion.equals(chest.left)) spine.quaternion.copy(chest.base)
        chest.base.copy(spine.quaternion)
        const amp = o.breath.chest[0] + (o.breath.chest[1] - o.breath.chest[0]) * st.winded
        chest.delta.setFromAxisAngle(X, -amp * br.inhale)
        spine.quaternion.multiply(chest.delta)
        chest.left.copy(spine.quaternion); chest.has = true
      }
      if (opts.mouth && ms) opts.mouth.open(Math.max(cur.jaw, o.breath.mouth * st.winded * br.outK))
      if (br.out && cold && opts.steam) opts.steam.puff(rig, 0.6 + 0.4 * st.winded)
    },
  }
  return rig
}

// ---- steam breath ----

/** Everyone's breath steam: one pool of soft points (one draw call), lit by the light the world passes. */
export class BreathSteam {
  readonly points: THREE.Points
  private pos: Float32Array
  private vel: Float32Array
  private age: Float32Array
  private next = 0
  private uni = { uLight: { value: new THREE.Color(0.5, 0.55, 0.65) }, uScale: { value: 400 }, uAlpha: { value: FACE.steam.alpha } }
  private tmp = new THREE.Vector3()
  private tmp2 = new THREE.Vector3()
  private rnd = frng(911)
  private o: typeof FACE
  constructor(t: Tracker, o = FACE) {
    this.o = o
    const n = o.steam.pool
    this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.age = new Float32Array(n).fill(1e9)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('age', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('seed', new THREE.BufferAttribute(Float32Array.from({ length: n }, (_, i) => (i * 0.6180339) % 1), 1))
    const S = o.steam
    const m = new THREE.ShaderMaterial({
      name: 'bf_steam', transparent: true, depthWrite: false, uniforms: this.uni,
      vertexShader: /* glsl */ `
        attribute float age; attribute float seed; uniform float uScale; varying float vA; varying float vSeed;
        void main() {
          vec4 mv = modelViewMatrix * vec4( position, 1.0 );
          gl_Position = projectionMatrix * mv;
          float size = mix( ${S.size[0].toFixed(3)}, ${S.size[1].toFixed(3)}, sqrt( clamp( age, 0.0, 1.0 ) ) );
          gl_PointSize = age >= 1.0 ? 0.0 : size * uScale / max( 0.05, -mv.z );
          vA = age; vSeed = seed;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLight; uniform float uAlpha; varying float vA; varying float vSeed;
        float bfH( vec2 q ) { return fract( sin( dot( q, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
        float bfN( vec2 q ) { vec2 i = floor( q ), f = fract( q ); f = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( bfH( i ), bfH( i + vec2( 1, 0 ) ), f.x ), mix( bfH( i + vec2( 0, 1 ) ), bfH( i + 1.0 ), f.x ), f.y ); }
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float d = dot( p, p );
          if ( d > 1.0 ) discard;
          // wisps: two octaves of noise, drifting and spreading with age, per particle
          vec2 q = p * 2.2 + vSeed * 17.0 + vec2( 0.0, vA * 1.5 );
          float n = bfN( q ) * 0.65 + bfN( q * 2.3 + 5.1 ) * 0.35;
          float fade = smoothstep( 0.0, 0.08, vA ) * ( 1.0 - smoothstep( 0.3, 1.0, vA ) );
          float a = uAlpha * fade * exp( -4.0 * d ) * ( 1.0 - d ) * smoothstep( 0.25, 0.75, n );
          gl_FragColor = vec4( uLight, a );
        }`,
    })
    this.points = new THREE.Points(g, m)
    this.points.name = 'bf_steam'
    this.points.frustumCulled = false
    this.points.renderOrder = 2
    t.track(g); t.track(m)
  }
  /** Pixels per metre at 1 m (the view's height and field of view). */
  setView(cam: THREE.PerspectiveCamera, heightPx: number): void { this.uni.uScale.value = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)) }
  /** The light on the steam (moon and sky; the world passes it). */
  setLight(c: THREE.Color): void { this.uni.uLight.value.copy(c).multiplyScalar(this.o.steam.gain) }
  puff(rig: FaceRig, k = 1): void {
    const S = this.o.steam
    rig.head.updateWorldMatrix(true, false)
    const at = this.tmp.copy(rig.mouthLocal).applyMatrix4(rig.head.matrixWorld)
    const dir = this.tmp2.copy(rig.aheadLocal).applyMatrix4(rig.head.matrixWorld).sub(at).normalize()
    const n = Math.round(S.per * k)
    for (let j = 0; j < n; j++) {
      const i = this.next
      this.next = (this.next + 1) % S.pool
      const sp = S.speed * (0.6 + 0.6 * this.rnd()) * k
      this.pos[i * 3] = at.x; this.pos[i * 3 + 1] = at.y; this.pos[i * 3 + 2] = at.z
      this.vel[i * 3] = dir.x * sp + (this.rnd() - 0.5) * 0.08
      this.vel[i * 3 + 1] = dir.y * sp + (this.rnd() - 0.5) * 0.05
      this.vel[i * 3 + 2] = dir.z * sp + (this.rnd() - 0.5) * 0.08
      this.age[i] = -j * 0.04 // a breath out takes a moment: later particles leave later
    }
  }
  update(dt: number): void {
    const S = this.o.steam, A = this.points.geometry.getAttribute('age') as THREE.BufferAttribute
    let live = false
    for (let i = 0; i < S.pool; i++) {
      if (this.age[i] >= S.life) { A.setX(i, 1); continue }
      live = true
      this.age[i] += dt
      if (this.age[i] < 0) { A.setX(i, 1); continue }
      const drag = Math.exp(-2.2 * dt)
      this.vel[i * 3] *= drag; this.vel[i * 3 + 2] *= drag
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * drag + S.rise * dt
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt
      A.setX(i, this.age[i] / S.life)
    }
    this.points.visible = live
    A.needsUpdate = true
    ;(this.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
  }
}
