// Teeth, tongue and mouth (Step 38). The forge's people have no mouth inside (the slit between the lips shows
// straight through the head) and no jaw. At load this adds, per character:
//   a jaw bone under the head, and the chin / lower lip reweighted onto it (so mouths can open: shouts, Step 41);
//   one skinned mesh (one draw) holding a dark mouth cavity, gums, a tongue and two rows of teeth: period teeth,
//   yellowed unevenly, a plaque line at the gum, chips and the odd gap; the dead lose many, their gums recede and
//   the mouth goes black-red.
// Pure placement / tooth maths is node-tested (mouth.test.ts).
import * as THREE from 'three'
import type { TierName } from './tiers.ts'
import type { Tracker } from './memory.ts'

// ---- tuning ----
export const MOUTH = {
  /** Half-arch tooth widths (mm, incisor to back molar) and heights (upper; lower teeth are 85% as tall). */
  widths: [8.5, 6.6, 7.6, 7, 6.8, 10, 9.5, 8.6],
  heights: [10.5, 9, 10, 8.2, 7.8, 7, 6.6, 6.2],
  thick: [6.5, 6.2, 7.5, 8.5, 8.8, 10, 10, 9.5],
  /** The arch: half-width at the back molars, depth front to back, how far behind the lip front the incisors sit (m). */
  archHalf: 0.026, archDepth: 0.038, behindLip: 0.012, overbite: 0.0016,
  /** Teeth and gums keep this far behind the skin in front of them, moving back at most `maxSetBack` (m, scaled). */
  skinGap: 0.0025, maxSetBack: 0.012,
  /** Eye-to-eye distance the sizes above are for (m): each head is scaled by its own. */
  eyeSpan: 0.063,
  /** The usual drop from the eyes to the slit between the lips (m, scaled). */
  eyeToSlit: 0.068,
  /** The slit slice: how deep a notch must go to count, the depth past which deeper does not score higher, and how
   *  much each metre from the usual height costs against a metre of depth. */
  sliceDeep: 0.0022, sliceDepthCap: 0.01, sliceNear: 0.6,
  /** Colours: young / old enamel, plaque, root (receded), gums, tongue, cavity; living and dead. */
  enamel: [0xe2d6b2, 0xb99f66] as [number, number], plaque: 0x8a6a34, root: 0x7a5a32,
  gum: 0xa6514e, gumDead: 0x3e1714, tongue: 0xa45450, tongueDead: 0x3a1311, cavity: 0x1a0807, cavityDead: 0x0c0303,
  rough: { teeth: 0.32, wet: 0.26, tongue: 0.62, cavity: 0.85 },
  /** How round the teeth shade (0 flat-faced blocks, 1 pebbles). */
  toothRound: 0.7,
  /** The mouth is lit less the deeper in it is (the lips and cheeks shade it): full light at the front teeth, down to
   *  `occFloor` this far (m, scaled) behind them; the cavity never above `occCavity`. */
  occDepth: 0.02, occFloor: 0.14, occCavity: 0.3, occTongue: 0.5,
  /** Sky / room reflections reach little of the inside of a mouth. */
  envLight: 0.35,
  /** Gaps: how many teeth missing (range) alive / dead; chips (share of teeth); gum recession for the dead (m). */
  missing: [0, 2] as [number, number], missingDead: [4, 10] as [number, number], chips: 0.18, recede: 0.0025,
  /** The jaw: hinge behind / above the mouth (m, scaled), how far below the slit the chin goes, max opening (rad). */
  hingeBack: 0.085, hingeUp: 0.012, chinDepth: 0.07, jawOpen: 0.38,
  /** Half-width of the lip lining cut open between the jaw and the head (m, scaled). */
  liningHalf: 0.027,
  /** The lips' corners (half-width, m, scaled): inside them the jaw parts the lips cleanly; past them, over
   *  `cornerBlend`, the cheek instead stretches over a ramp `cheekRamp` tall. */
  cornerHalf: 0.023, cornerBlend: 0.012, cheekRamp: 0.02,
  tiers: ['medium', 'high', 'ultra'] as TierName[],
}
// ----------------

/** A small seeded random. */
export function rng(seed: number): () => number {
  let s = (seed >>> 0) || 1
  return () => { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x297a2d39) >>> 0; s ^= s >>> 12; return (s >>> 0) / 4294967296 }
}

/** A seed from a name. */
export function seedOf(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0 }

/** Where the mouth is, from face points (bind pose: x across, y up, z forward) and the eye midpoint: the slit height
 *  (the deepest notch between the lips on the midline), the lip front and the midline x. */
export function findMouth(P: ArrayLike<number>, eye: [number, number, number], s = 1): { x: number; slit: number; front: number } | null {
  const bins = new Map<number, number>()
  for (let i = 0; i < P.length / 3; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]
    if (Math.abs(x - eye[0]) > 0.004 * s) continue
    const dy = eye[1] - y
    if (dy < 0.045 * s || dy > 0.12 * s || z < eye[2] - 0.02 * s) continue
    const b = Math.round((y / s) * 1000)
    bins.set(b, Math.max(bins.get(b) ?? -Infinity, z))
  }
  if (bins.size < 8) return null
  const ys = [...bins.keys()].sort((a, b) => a - b)
  const zs = ys.map((y) => bins.get(y)!)
  // the lips: two forward points with a dip (or a gap: the slit is often open) between; the one nearest the usual
  // mouth height (about 72 mm under the eyes) wins over the chin's fold
  let best: { slit: number; front: number; score: number } | null = null
  const want = eye[1] - MOUTH.eyeToSlit * s
  const consider = (y: number, depth: number, front: number) => {
    const score = depth / s - Math.abs(y - want) / s * 0.8
    if (depth > 0.0008 * s && (!best || score > best.score)) best = { slit: y, front, score }
  }
  for (let i = 1; i < ys.length - 1; i++) {
    const up = Math.max(...zs.slice(i + 1, Math.min(zs.length, i + 12)))
    const dn = Math.max(...zs.slice(Math.max(0, i - 11), i))
    consider((ys[i] / 1000) * s, Math.min(up, dn) - zs[i], Math.max(up, dn))
  }
  for (let i = 0; i < ys.length - 1; i++) {
    if (ys[i + 1] - ys[i] < 2) continue
    // a gap of 1 mm or more on the midline between two lips: the open slit (as deep as a dip can be)
    const dn = Math.max(...zs.slice(Math.max(0, i - 10), i + 1)), up = Math.max(...zs.slice(i + 1, Math.min(zs.length, i + 11)))
    if (Math.min(up, dn) > Math.max(...zs) - 0.012 * s) consider(((ys[i] + ys[i + 1]) / 2000) * s, 0.008 * s, Math.max(up, dn))
  }
  if (!best) return null
  const b = best as { slit: number; front: number }
  // the lip front: the most forward point within 7 mm of the slit (not the nose or chin)
  let front = -Infinity
  ys.forEach((y, i) => { if (Math.abs((y / 1000) * s - b.slit) <= 0.007 * s) front = Math.max(front, zs[i]) })
  return { x: eye[0], slit: b.slit, front: Number.isFinite(front) ? front : b.front }
}

/** The face's front surface along a vertical line at x = x0: the most forward z the mesh reaches at each of `cells`
 *  heights from `lo` up in `step`s (-Infinity where it has none), ignoring surface behind `minZ`. */
export function sliceColumn(P: ArrayLike<number>, index: ArrayLike<number>, x0: number, lo: number, cells: number, step: number, minZ = -Infinity): Float64Array {
  const col = new Float64Array(cells).fill(-Infinity)
  for (let t = 0; t < index.length; t += 3) {
    const v = [index[t], index[t + 1], index[t + 2]]
    const xs = v.map((k) => P[k * 3])
    if (Math.min(...xs) > x0 || Math.max(...xs) < x0) continue
    const pts: [number, number][] = [] // where the triangle's edges cross x = x0: (y, z)
    for (let e = 0; e < 3; e++) {
      const a = v[e], b = v[(e + 1) % 3], xa = P[a * 3], xb = P[b * 3]
      if ((xa - x0) * (xb - x0) > 0 || xa === xb) continue
      const f = (x0 - xa) / (xb - xa)
      pts.push([P[a * 3 + 1] + (P[b * 3 + 1] - P[a * 3 + 1]) * f, P[a * 3 + 2] + (P[b * 3 + 2] - P[a * 3 + 2]) * f])
    }
    if (pts.length < 2) continue
    const [p, q] = pts[0][0] < pts[1][0] ? [pts[0], pts[1]] : [pts[1], pts[0]]
    if (q[1] < minZ && p[1] < minZ) continue
    for (let c = Math.max(0, Math.ceil((p[0] - lo) / step)); c < cells && lo + c * step <= q[0]; c++) {
      const y = lo + c * step, z = q[0] > p[0] ? p[1] + ((q[1] - p[1]) * (y - p[0])) / (q[0] - p[0]) : Math.max(p[1], q[1])
      if (z > col[c]) col[c] = z
    }
  }
  return col
}

/** The slit, found exactly near a first guess: slice the face mesh down the midline (and 4 mm either side) and
 *  look, from the front, for the narrow place where the surface falls away into the mouth (or there is none: a
 *  gap). Lips meet in a line too thin for any point profile; a slice sees it. Returns the height, or null. */
export function slitFromSlice(P: ArrayLike<number>, index: ArrayLike<number>, guess: { x: number; slit: number; front: number }, s = 1): number | null {
  const step = 0.00025 * s, lo = guess.slit - 0.03 * s, cells = Math.round((0.06 * s) / step)
  const deep = MOUTH.sliceDeep * s, side = Math.round((0.006 * s) / step)
  const cols = [-0.004 * s, 0, 0.004 * s].map((dx) => sliceColumn(P, index, guess.x + dx, lo, cells, step, guess.front - 0.06 * s))
  // how far each height sits behind the surface above and below it (within 6 mm), the middle of the three slices
  const depthAt = (col: Float64Array, c: number) => {
    let up = -Infinity, dn = -Infinity
    for (let k = 1; k <= side; k++) { up = Math.max(up, col[c + k]); dn = Math.max(dn, col[c - k]) }
    const d = Math.min(up, dn) - col[c]
    return Number.isFinite(d) ? d : Number.isFinite(Math.min(up, dn)) ? deep * 2 : 0 // nothing there at all: a gap
  }
  const d = new Float64Array(cells)
  for (let c = side; c < cells - side; c++) d[c] = cols.map((col) => depthAt(col, c)).sort((a, b) => a - b)[1]
  // each run of notch at least `deep` is scored by its deepest point (lips meeting go well in; a crease does not)
  // less its distance from the guess; a run wider than a slit is a fold, not lips
  let best: { y: number; score: number } | null = null
  for (let c = side; c < cells - side;) {
    if (d[c] < deep) { c++; continue }
    let e = c, top = c
    while (e + 1 < cells - side && d[e + 1] >= deep) { e++; if (d[e] > d[top]) top = e }
    const y = lo + top * step, wide = (e - c + 1) * step
    const score = Math.min(d[top], MOUTH.sliceDepthCap * s) / s - (Math.abs(y - guess.slit) / s) * MOUTH.sliceNear - (wide > 0.006 * s ? 1 : 0)
    if (!best || score > best.score) best = { y, score }
    c = e + 1
  }
  return best ? best.y : null
}

export interface Tooth { side: -1 | 1; n: number; upper: boolean; x: number; z: number; ang: number; w: number; h: number; t: number; missing: boolean; chip: number }

/** Both rows of teeth along the arch, around (0, 0) at the incisors' front, scaled by `s`. */
export function teeth(s: number, seed: number, dead: boolean, o = MOUTH): Tooth[] {
  const r = rng(seed)
  const out: Tooth[] = []
  const [lo, hi] = dead ? o.missingDead : o.missing
  const gone = new Set<string>()
  const nMissing = lo + Math.floor(r() * (hi - lo + 1))
  for (let k = 0; k < nMissing * 8 && gone.size < nMissing; k++) {
    // living people lose back teeth first; the dead any
    const n = dead ? Math.floor(r() * 8) : 3 + Math.floor(r() * 5)
    gone.add(`${r() < 0.5 ? 'u' : 'l'}${r() < 0.5 ? -1 : 1}${n}`)
  }
  for (const upper of [true, false]) for (const side of [-1, 1] as const) {
    // walk the arch (a parabola z = -depth (x / half)^2) by arc length
    let along = 0
    for (let n = 0; n < o.widths.length; n++) {
      const w = (o.widths[n] / 1000) * s * (upper ? 1 : n < 2 ? 0.72 : 0.95)
      along += w / 2
      const k = archAt(along, s, o)
      along += w / 2
      out.push({
        side, n, upper, x: k.x * side, z: k.z - (upper ? 0 : o.overbite * s), ang: k.ang * side, w,
        h: (o.heights[n] / 1000) * s * (upper ? 1 : 0.85), t: (o.thick[n] / 1000) * s,
        missing: gone.has(`${upper ? 'u' : 'l'}${side}${n}`), chip: r() < o.chips ? 0.25 + r() * 0.35 : 0,
      })
    }
  }
  return out
}

/** Point on the arch at arc length `a` from the middle: x, z and the tangent's angle (rad about y). */
export function archAt(a: number, s: number, o = MOUTH): { x: number; z: number; ang: number } {
  const half = o.archHalf * s, depth = o.archDepth * s
  // integrate the parabola numerically
  let x = 0, len = 0
  const dz = (x: number) => (-2 * depth * x) / (half * half)
  while (len < a && x < half * 1.6) { const step = 0.0002 * s; len += step * Math.hypot(1, dz(x)); x += step }
  return { x, z: -depth * (x / half) ** 2, ang: Math.atan(dz(x)) }
}

// ---------------------------------------------------------------- three side

const col = (c: number) => new THREE.Color(c)

interface Parts { p: number[]; n: number[]; c: number[]; r: number[]; jaw: number[]; i: number[] }

function box(g: Parts, centre: THREE.Vector3, ang: number, w: number, h: number, t: number, top: THREE.Color, bottom: THREE.Color, jaw: number, rough: number, taper = 0.8, chip = 0, down = true) {
  // a tapered block: full size at the gum (y = 0), `taper` at the biting edge (y = -h for upper, +h for lower)
  const rot = new THREE.Matrix4().makeRotationY(-ang)
  const base = g.p.length / 3
  const sy = down ? -1 : 1
  const corners: [number, number, number, number][] = []
  for (const yk of [0, 1]) for (const [xs, zs] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const k = yk ? taper : 1
    let yy = sy * h * yk
    if (yk && chip && xs > 0 && zs > 0) yy -= sy * h * chip
    corners.push([(xs * w * k) / 2, yy, (zs * t * k) / 2, yk])
  }
  const v = new THREE.Vector3()
  const faces = [[0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]]
  for (const f of faces) {
    const b = g.p.length / 3
    const pts = f.map((ci) => v.set(corners[ci][0], corners[ci][1], corners[ci][2]).applyMatrix4(rot).add(centre).clone())
    const nrm = new THREE.Vector3().subVectors(pts[1], pts[0]).cross(new THREE.Vector3().subVectors(pts[2], pts[0])).normalize()
    // outward: away from the block's middle
    const mid = new THREE.Vector3().copy(centre).add(new THREE.Vector3(0, (sy * h) / 2, 0))
    const flip = nrm.dot(new THREE.Vector3().subVectors(pts[0], mid)) < 0
    if (flip) nrm.negate()
    pts.forEach((q, k) => {
      // shaded round: mostly the direction from the block's middle (the same at a corner from every face)
      const rn = new THREE.Vector3().subVectors(q, mid).normalize().multiplyScalar(MOUTH.toothRound).addScaledVector(nrm, 1 - MOUTH.toothRound).normalize()
      g.p.push(q.x, q.y, q.z); g.n.push(rn.x, rn.y, rn.z)
      const c = corners[f[k]][3] ? bottom : top
      g.c.push(c.r, c.g, c.b); g.r.push(rough); g.jaw.push(jaw)
    })
    if (flip) g.i.push(b, b + 2, b + 1, b, b + 3, b + 2)
    else g.i.push(b, b + 1, b + 2, b, b + 2, b + 3)
  }
  return base
}

function ellipsoid(g: Parts, c: THREE.Vector3, rx: number, ry: number, rz: number, color: THREE.Color, jaw: number, rough: number, inside: boolean, lat = 7, lon = 12, half = false) {
  const base = g.p.length / 3
  const lats = half ? Math.ceil(lat / 2) : lat
  for (let a = 0; a <= lats; a++) {
    const th = (a / lat) * Math.PI
    for (let b = 0; b <= lon; b++) {
      const ph = (b / lon) * Math.PI * 2
      const d = new THREE.Vector3(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph))
      g.p.push(c.x + d.x * rx, c.y + d.y * ry, c.z + d.z * rz)
      const n = new THREE.Vector3(d.x / rx, d.y / ry, d.z / rz).normalize()
      if (inside) n.negate()
      g.n.push(n.x, n.y, n.z); g.c.push(color.r, color.g, color.b); g.r.push(rough); g.jaw.push(jaw)
    }
  }
  for (let a = 0; a < lats; a++) for (let b = 0; b < lon; b++) {
    const i0 = base + a * (lon + 1) + b, i1 = i0 + 1, i2 = i0 + lon + 1, i3 = i2 + 1
    // (i0, i1, i2) faces out of this grid; the cavity's faces point in
    if (inside) g.i.push(i0, i2, i1, i1, i2, i3)
    else g.i.push(i0, i1, i2, i1, i3, i2)
  }
}

export interface MouthRig { jaw: THREE.Bone; open(k: number): void; rest: THREE.Quaternion }

/** Add the mouth inside and a jaw to a character (full models; Medium and up). Returns the jaw rig, or null. */
export function applyMouth(root: THREE.Object3D, tier: TierName, t: Tracker, opts: { dead?: boolean; seed?: number } = {}, o = MOUTH): MouthRig | null {
  if (!o.tiers.includes(tier)) return null
  let face: THREE.SkinnedMesh | null = null, eyes: THREE.SkinnedMesh | null = null
  const skins: THREE.SkinnedMesh[] = []
  root.traverse((x) => {
    const m = x as THREE.SkinnedMesh
    if (!m.isSkinnedMesh || /_lod|_far/.test(m.name)) return
    const name = (m.material as THREE.Material).name
    if (/^mh_skin/.test(name)) skins.push(m)
    if (name === 'mh_skin_face') face = m
    if (/eyes_ball|fire_eyes/.test(name)) eyes = m
  })
  face ??= skins.find((m) => (m.material as THREE.Material).name === 'mh_skin') ?? null
  if (!face || !eyes) return null
  const fm = face as THREE.SkinnedMesh, em = eyes as THREE.SkinnedMesh
  if (fm.userData.bfMouth) return null
  em.geometry.computeBoundingBox()
  const eb = em.geometry.boundingBox!
  const eye = eb.getCenter(new THREE.Vector3())
  const span = (eb.max.x - eb.min.x) - (eb.max.y - eb.min.y) // centre to centre: the box width less one eyeball
  const s = span / o.eyeSpan
  const fp = fm.geometry.getAttribute('position')
  const P = new Float32Array(fp.count * 3)
  for (let i = 0; i < fp.count; i++) { P[i * 3] = fp.getX(i); P[i * 3 + 1] = fp.getY(i); P[i * 3 + 2] = fp.getZ(i) }
  const found = findMouth(P, [eye.x, eye.y, eye.z], s)
  if (!found) return null
  // the slit exactly: a slice through the lips (they meet in a line too thin for the point profile to see)
  // (searched about the usual height under the eyes: the profile's own guess can be the chin's fold)
  const gap = fm.geometry.index ? slitFromSlice(P, fm.geometry.index.array, { ...found, slit: eye.y - o.eyeToSlit * s }, s) : null
  const mouth = { ...found }
  if (gap !== null && gap !== found.slit) {
    mouth.slit = gap
    let front = -Infinity // the lips' front again, around the slit that was found
    for (let i = 0; i < fp.count; i++) if (Math.abs(P[i * 3] - found.x) < 0.005 * s && Math.abs(P[i * 3 + 1] - gap) < 0.007 * s) front = Math.max(front, P[i * 3 + 2])
    if (Number.isFinite(front)) mouth.front = front
  }
  const skel = fm.skeleton
  const headI = skel.bones.findIndex((b) => /^head$/i.test(b.name))
  if (headI < 0) return null
  const head = skel.bones[headI]
  // ---- the jaw bone (same index on every copy of this cast: every copy adds it the same way)
  const hinge = new THREE.Vector3(mouth.x, mouth.slit + o.hingeUp * s, mouth.front - o.hingeBack * s)
  const jawBindWorld = new THREE.Matrix4().multiplyMatrices(fm.bindMatrix, new THREE.Matrix4().makeTranslation(hinge.x, hinge.y, hinge.z))
  const headBindWorld = skel.boneInverses[headI].clone().invert()
  const jaw = new THREE.Bone()
  jaw.name = 'bf_jaw'
  new THREE.Matrix4().multiplyMatrices(headBindWorld.clone().invert(), jawBindWorld).decompose(jaw.position, jaw.quaternion, jaw.scale)
  head.add(jaw)
  jaw.updateMatrixWorld(true)
  const jawI = skel.bones.length
  skel.boneInverses = skel.boneInverses.slice(0, skel.bones.length) // its own array (copies share one: face.ts joinBone)
  skel.bones.push(jaw)
  skel.boneInverses.push(jawBindWorld.clone().invert())
  skel.boneMatrices = new Float32Array(skel.bones.length * 16)
  skel.boneTexture?.dispose()
  skel.boneTexture = null
  // ---- reweight the chin and lower lip (once per geometry)
  for (const m of skins) {
    // a skin can carry its own copy of the skeleton (the hero's body and face come apart): the jaw joins that too, at
    // its own index; a skin whose bind differs from the face's is left unweighted (its jaw would sit elsewhere)
    let mJaw = jawI
    if (m.skeleton !== skel) {
      const sk = m.skeleton
      mJaw = sk.bones.indexOf(jaw)
      if (mJaw < 0) {
        if (!m.bindMatrix.equals(fm.bindMatrix) || !sk.bones.some((b) => /^head$/i.test(b.name))) mJaw = -1
        else {
          mJaw = sk.bones.length
          sk.boneInverses = sk.boneInverses.slice(0, sk.bones.length)
          sk.bones.push(jaw); sk.boneInverses.push(jawBindWorld.clone().invert())
          sk.boneMatrices = new Float32Array(sk.bones.length * 16)
          sk.boneTexture?.dispose(); sk.boneTexture = null
        }
      }
    }
    const g = m.geometry
    if (g.userData.bfJaw === mJaw) continue
    g.userData.bfJaw = mJaw
    const mHead = m.skeleton.bones.findIndex((b) => /^head$/i.test(b.name))
    const pos = g.getAttribute('position'), si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight')
    const PP = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) { PP[i * 3] = pos.getX(i); PP[i * 3 + 1] = pos.getY(i); PP[i * 3 + 2] = pos.getZ(i) }
    if (m !== fm && fm !== null && g.index) {
      // a second face hidden under the face mesh (some sets keep the body's own): drop its triangles round the mouth,
      // the face mesh covers them, and they'd stretch across an open mouth
      const keep: number[] = [], ix = g.index.array
      const inMouth = (v: number) => Math.abs(PP[v * 3] - mouth.x) < 0.04 * s && PP[v * 3 + 1] > mouth.slit - 0.035 * s && PP[v * 3 + 1] < mouth.slit + 0.014 * s && PP[v * 3 + 2] > mouth.front - 0.03 * s
      for (let t = 0; t < ix.length; t += 3) if (!(inMouth(ix[t]) && inMouth(ix[t + 1]) && inMouth(ix[t + 2]))) keep.push(ix[t], ix[t + 1], ix[t + 2])
      if (keep.length < ix.length) { g.setIndex(keep); g.userData.bfMouthCut = (ix.length - keep.length) / 3 }
    }
    if (mJaw < 0) continue
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
      // a hard step under the slit between the mouth's corners (a ramp there would stretch the lip into a curtain);
      // the soft falloffs are sideways and down the chin
      // past the corners the cheek stretches: a ramp down from the slit's height, blended in over `cornerBlend`
      const step = y < mouth.slit - 0.0004 * s ? 1 : 0
      const ramp = Math.max(0, Math.min(1, (mouth.slit - y) / (o.cheekRamp * s)))
      const past = Math.max(0, Math.min(1, (Math.abs(x - mouth.x) - o.cornerHalf * s) / (o.cornerBlend * s)))
      const below = step * (1 - past) + ramp * ramp * (3 - 2 * ramp) * past
      if (below <= 0) continue
      const front = (z - (hinge.z + 0.015 * s)) / (0.02 * s)
      const lateral = 1 - Math.abs(x - mouth.x) / (0.065 * s)
      const chin = 1 - (mouth.slit - o.chinDepth * s - y) / (0.025 * s)
      const w = Math.min(1, below) * Math.min(1, Math.max(0, front)) * Math.min(1, Math.max(0, lateral * 2.5)) * Math.min(1, Math.max(0, chin))
      if (w <= 0.001) continue
      let hk = -1, hw = 0
      for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === mHead) { hk = k; hw = sw.getComponent(i, k) }
      if (hk < 0 || hw < 0.3) continue
      let free = -1, minW = Infinity
      for (let k = 0; k < 4; k++) if (k !== hk && sw.getComponent(i, k) < minW) { minW = sw.getComponent(i, k); free = k }
      // only a free (or nearly free) slot: folding a real weight into the head would move the skin at rest
      if (free < 0 || minW > 0.04) continue
      const move = hw * w
      sw.setComponent(i, hk, hw - move + minW)
      si.setComponent(i, free, mJaw)
      sw.setComponent(i, free, move)
    }
    si.needsUpdate = true; sw.needsUpdate = true
    // the lips' inside lining joins top and bottom behind the lips: its triangles that would stretch between head and
    // jaw are cut, so an open mouth shows the mouth inside (and a closed one a dark line, not the background)
    if (g.index) {
      const jw = new Float32Array(pos.count)
      for (let i = 0; i < pos.count; i++) for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === mJaw) jw[i] += sw.getComponent(i, k)
      const ix = g.index.array, keep: number[] = []
      const lining = (v: number) => Math.abs(PP[v * 3] - mouth.x) < MOUTH.liningHalf * s && Math.abs(PP[v * 3 + 1] - mouth.slit) < 0.005 * s && PP[v * 3 + 2] > mouth.front - 0.035 * s
      for (let t = 0; t < ix.length; t += 3) {
        const a = ix[t], b = ix[t + 1], c = ix[t + 2]
        const mixed = Math.max(jw[a], jw[b], jw[c]) - Math.min(jw[a], jw[b], jw[c]) > 0.35
        if (!(mixed && lining(a) && lining(b) && lining(c))) keep.push(a, b, c)
      }
      if (keep.length < ix.length) { g.setIndex(keep); g.userData.bfLiningCut = (ix.length - keep.length) / 3 }
    }
  }
  // ---- the mouth inside: one skinned mesh
  const dead = !!opts.dead
  const r = rng(opts.seed ?? 1)
  const g: Parts = { p: [], n: [], c: [], r: [], jaw: [], i: [] }
  const front = new THREE.Vector3(mouth.x, mouth.slit, mouth.front - o.behindLip * s)
  const age = dead ? 0.6 + r() * 0.4 : r() * 0.8
  const enamel = col(o.enamel[0]).lerp(col(o.enamel[1]), age)
  const plaque = col(o.plaque)
  const gumC = col(dead ? o.gumDead : o.gum)
  const recede = dead ? o.recede * s : 0
  const set = teeth(s, opts.seed ?? 1, dead)
  // each row sits at least `skinGap` behind the skin in front of it (a thin chin or a deep fold under the lower lip
  // would otherwise show the gum through): slice the face down the middle and a little either side
  const back = { upper: 0, lower: 0 }
  if (fm.geometry.index) {
    const step = 0.00025 * s, lo = mouth.slit - 0.03 * s, cells = Math.round((0.06 * s) / step)
    const cs = [-0.008 * s, 0, 0.008 * s].map((dx) => sliceColumn(P, fm.geometry.index!.array, mouth.x + dx, lo, cells, step, mouth.front - 0.05 * s))
    for (const upper of [true, false]) {
      const inc = set.filter((tt) => tt.upper === upper && tt.n === 0)
      const rowFront = front.z + Math.max(0, ...inc.map((tt) => tt.z + (tt.t * 1.15) / 2))
      const y0 = upper ? mouth.slit + 0.002 * s : mouth.slit - 0.019 * s, y1 = upper ? mouth.slit + 0.019 * s : mouth.slit - 0.002 * s
      let skin = Infinity
      for (let c = Math.ceil((y0 - lo) / step); c <= (y1 - lo) / step && c < cells; c++) for (const col of cs) if (Number.isFinite(col[c])) skin = Math.min(skin, col[c])
      if (Number.isFinite(skin)) back[upper ? 'upper' : 'lower'] = Math.min(o.maxSetBack * s, Math.max(0, rowFront - (skin - o.skinGap * s)))
    }
  }
  fm.userData.bfMouthAt = { slit: mouth.slit, front: mouth.front, s, back }
  for (const tt of set) {
    const at = new THREE.Vector3(front.x + tt.x, 0, front.z + tt.z - (tt.upper ? back.upper : back.lower))
    const gumY = tt.upper ? front.y + 0.0085 * s : front.y - 0.0095 * s
    const jawW = tt.upper ? 0 : 1
    // the gum over this tooth
    const gc = gumC.clone().multiplyScalar(0.9 + r() * 0.2)
    box(g, new THREE.Vector3(at.x, gumY + (tt.upper ? 0.004 * s - recede : -0.004 * s + recede), at.z), tt.ang, tt.w * 1.06, 0.004 * s, tt.t * 1.15, gc, gc, jawW, o.rough.wet, 1, 0, tt.upper)
    if (tt.missing) continue
    const tint = enamel.clone().multiplyScalar(0.88 + r() * 0.2).lerp(col(0x6a5030), dead ? r() * 0.4 : r() * r() * 0.25)
    const top = (recede ? col(o.root) : plaque.clone().lerp(tint, 0.45))
    box(g, new THREE.Vector3(at.x, gumY + (tt.upper ? recede : -recede), at.z), tt.ang, tt.w * 0.94, tt.h + recede, tt.t, top, tint, jawW, o.rough.teeth, tt.n < 3 ? 0.85 : 0.9, tt.chip, tt.upper)
  }
  // tongue (on the jaw) and the dark cavity behind everything (inside faces; on the head)
  const tongueFrom = g.p.length / 3
  ellipsoid(g, new THREE.Vector3(front.x, front.y - 0.008 * s, front.z - 0.026 * s), 0.021 * s, 0.0075 * s, 0.03 * s, col(dead ? o.tongueDead : o.tongue), 1, o.rough.tongue, false, 6, 12, true)
  const cavityFrom = g.p.length / 3
  ellipsoid(g, new THREE.Vector3(front.x, front.y - 0.004 * s, front.z - 0.036 * s), 0.03 * s, 0.024 * s, 0.034 * s, col(dead ? o.cavityDead : o.cavity), 0, o.rough.cavity, true, 7, 14)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(g.c, 3))
  const ro: number[] = [], teethZ = front.z
  for (let k = 0; k < g.r.length; k++) {
    let occ = Math.max(o.occFloor, Math.min(1, 1 - (teethZ - g.p[k * 3 + 2]) / (o.occDepth * s)))
    if (k >= cavityFrom) occ = Math.min(occ, o.occCavity)
    else if (k >= tongueFrom) occ = Math.min(occ, o.occTongue)
    ro.push(g.r[k], occ)
  }
  geo.setAttribute('bfRough', new THREE.Float32BufferAttribute(ro, 2))
  const n = g.p.length / 3, sI: number[] = [], sW: number[] = []
  for (let k = 0; k < n; k++) { sI.push(g.jaw[k] ? jawI : headI, 0, 0, 0); sW.push(1, 0, 0, 0) }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sI, 4))
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sW, 4))
  geo.setIndex(g.i)
  geo.computeBoundingSphere()
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: o.envLight })
  mat.name = 'bf_mouth'
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 bfRough;\nvarying vec2 vBfRough;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBfRough = bfRough;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vBfRough;').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vBfRough.x;').replace('#include <opaque_fragment>', 'outgoingLight *= vBfRough.y;\n#include <opaque_fragment>')
  }
  mat.customProgramCacheKey = () => 'bf_mouth'
  const mesh = new THREE.SkinnedMesh(geo, mat)
  mesh.name = fm.name + '_mouth'
  mesh.bind(skel, fm.bindMatrix)
  mesh.frustumCulled = false
  mesh.castShadow = false
  fm.add(mesh)
  fm.userData.bfMouth = true
  t.track(geo); t.track(mat)
  const rest = jaw.quaternion.clone()
  // the jaw's own axes are the figure's at bind: opening turns the chin down about x
  const q = new THREE.Quaternion(), jawAxis = new THREE.Vector3(1, 0, 0)
  return {
    jaw, rest,
    open(k: number) { jaw.quaternion.copy(rest).multiply(q.setFromAxisAngle(jawAxis, Math.max(0, Math.min(1, k)) * o.jawOpen)) },
  }
}
