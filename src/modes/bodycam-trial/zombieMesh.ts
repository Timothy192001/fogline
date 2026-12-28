// Bodycam Trial zombies: procedural ragged body as ONE skinned mesh per zombie (one draw call + shadow).
// Original geometry and textures, built at runtime: gaunt pale skin with ribs and spine showing, sunken
// eyes and cheeks, matted dark hair, a hinged jaw, long bony claws, and torn clothes per kind (bare-chested
// in rags, a stained patient gown, a tattered orderly's jacket). Rigid bone binding with half-blended joint
// rings; geometry and material are shared by every zombie of a kind.
import * as THREE from 'three'
import { B, BONES, BONE_COUNT, OFFSET, PARENT, bindPositions } from './zombieRig.ts'
import { rng, type ZombieKind } from './zombieBrain.ts'

type RGB = [number, number, number]
interface Ring { y: number; rx: number; rz: number; cx?: number; cz?: number }
interface TubeOptions {
  bone: number
  /** Axis the rings march along in bone space. */
  axis?: 'y' | 'z'
  seg?: number
  color: (u: number, v: number, x: number, y: number, z: number) => RGB
  /** Close the first / last ring with a cap. */
  caps?: [boolean, boolean]
  /** Blend the first ring half with the parent bone (soft joint). */
  blendFirst?: number
  /** Per-vertex extra weights, e.g. a skirt hem following the thighs. */
  weights?: (ring: number, angle: number, rings: number) => [number, number][] | null
  /** Ragged hem: random offsets on the last ring along the axis (m). */
  hem?: number
  /** Share of quads torn out. */
  holes?: number
  /** Skip quads whose angle (0 = +X, pi/2 = front) passes this test (open back of a gown). */
  skip?: (angle: number, ring: number) => boolean
  /** Radial noise (m) for lumpy flesh or crumpled cloth. */
  lumps?: number
  /** Insert rings so none are further apart than this (m): smaller tears, softer folds. */
  step?: number
}

function subdivide(rings: Ring[], step: number): Ring[] {
  const out: Ring[] = [rings[0]]
  for (let k = 1; k < rings.length; k++) {
    const a = rings[k - 1], b = rings[k]
    const n = Math.max(1, Math.ceil(Math.abs(b.y - a.y) / step))
    for (let i = 1; i <= n; i++) {
      const t = i / n
      const l = (u: number | undefined, v: number | undefined) => (u ?? 0) + ((v ?? 0) - (u ?? 0)) * t
      out.push({ y: a.y + (b.y - a.y) * t, rx: a.rx + (b.rx - a.rx) * t, rz: a.rz + (b.rz - a.rz) * t, cx: l(a.cx, b.cx), cz: l(a.cz, b.cz) })
    }
  }
  return out
}

const sRGB = (c: RGB): RGB => {
  const t = new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace)
  return [t.r, t.g, t.b]
}
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const shade = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k]
const clamp01 = (v: number) => v < 0 ? 0 : v > 1 ? 1 : v

class Builder {
  pos: number[] = []
  col: number[] = []
  uv: number[] = []
  si: number[] = []
  sw: number[] = []
  idx: number[] = []
  seams: [number, number][] = []
  private bind = bindPositions()
  random: () => number
  constructor(random: () => number) {
    this.random = random
  }

  vertex(bone: number, x: number, y: number, z: number, c: RGB, u: number, v: number, w: [number, number][]) {
    const i = this.pos.length / 3
    this.pos.push(x + this.bind[bone * 3], y + this.bind[bone * 3 + 1], z + this.bind[bone * 3 + 2])
    const lin = sRGB(c)
    this.col.push(lin[0], lin[1], lin[2])
    this.uv.push(u, v)
    const sorted = w.slice(0, 4)
    while (sorted.length < 4) sorted.push([0, 0])
    const total = sorted.reduce((s, [, k]) => s + k, 0) || 1
    for (const [b, k] of sorted) { this.si.push(b); this.sw.push(k / total) }
    return i
  }

  tube(input: Ring[], o: TubeOptions) {
    const rings = o.step ? subdivide(input, o.step) : input
    const seg = o.seg ?? 10, axis = o.axis ?? 'y', r = this.random
    const rows: number[][] = []
    const uOff = r(), vOff = r() * 4
    let vAcc = 0
    rings.forEach((ring, k) => {
      const row: number[] = []
      const hem = o.hem && k === rings.length - 1 ? o.hem : 0
      if (k > 0) vAcc += Math.abs(ring.y - rings[k - 1].y) * 3
      for (let s = 0; s <= seg; s++) {
        const a = (s % seg) / seg * Math.PI * 2
        const lump = o.lumps ? 1 + (r() - 0.5) * o.lumps * 2 / Math.max(ring.rx, 0.01) : 1
        const along = ring.y + (hem ? -(0.3 + r() * 0.7) * hem : 0)
        const ca = Math.cos(a), sa = Math.sin(a)
        let x: number, y: number, z: number
        if (axis === 'y') { x = (ring.cx ?? 0) + ring.rx * ca * lump; y = along; z = (ring.cz ?? 0) + ring.rz * sa * lump }
        else { x = (ring.cx ?? 0) + ring.rx * ca * lump; y = (ring.cz ?? 0) + ring.rz * sa * lump; z = along }
        let w: [number, number][] = [[o.bone, 1]]
        if (k === 0 && o.blendFirst && PARENT[o.bone] >= 0) w = [[o.bone, 1 - o.blendFirst], [PARENT[o.bone], o.blendFirst]]
        const extra = o.weights?.(k, a, rings.length)
        if (extra) w = extra
        const u = s / seg + uOff, v = vAcc + vOff
        row.push(this.vertex(o.bone, x, y, z, o.color(s / seg, k / Math.max(1, rings.length - 1), x, y, z), u, v, w))
      }
      this.seams.push([row[0], row[seg]])
      rows.push(row)
    })
    // Faces. Winding so that normals point outward for both axes.
    const flip = axis === 'z'
    for (let k = 0; k < rows.length - 1; k++) {
      for (let s = 0; s < seg; s++) {
        const a = (s / seg) * Math.PI * 2
        if (o.skip?.(a, k)) continue
        if (o.holes && r() < o.holes && k > 0) continue
        const p0 = rows[k][s], p1 = rows[k][s + 1], p2 = rows[k + 1][s], p3 = rows[k + 1][s + 1]
        // ring k -> k+1 goes "up" the axis when rings ascend; outward winding depends on direction
        const up = rings[k + 1].y > rings[k].y
        if (up !== flip) this.idx.push(p0, p2, p1, p1, p2, p3)
        else this.idx.push(p0, p1, p2, p1, p3, p2)
      }
    }
    const caps = o.caps ?? [false, false]
    for (const end of [0, 1]) {
      if (!caps[end]) continue
      const k = end ? rows.length - 1 : 0
      const ring = rings[k]
      const c = axis === 'y' ? [ring.cx ?? 0, ring.y, ring.cz ?? 0] : [ring.cx ?? 0, ring.cz ?? 0, ring.y]
      const col = o.color(0.5, end, c[0], c[1], c[2])
      const centre = this.vertex(o.bone, c[0], c[1], c[2], col, 0.5, 0.5, [[o.bone, 1]])
      const dirUp = rings[rows.length - 1].y > rings[0].y
      for (let s = 0; s < seg; s++) {
        const a = rows[k][s], b = rows[k][s + 1]
        const outward = (end === 1) === dirUp
        if (outward !== flip) this.idx.push(centre, b, a)
        else this.idx.push(centre, a, b)
      }
    }
  }

  /** Lat-long ellipsoid with a per-vertex shaper (skull, joints). */
  blob(bone: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, lat: number, lon: number,
    shape: (ux: number, uy: number, uz: number) => { push: number; color: RGB }) {
    const rows: number[][] = []
    for (let i = 0; i <= lat; i++) {
      const phi = -Math.PI / 2 + (i / lat) * Math.PI
      const row: number[] = []
      for (let j = 0; j <= lon; j++) {
        const th = (j % lon) / lon * Math.PI * 2
        const ux = Math.cos(phi) * Math.cos(th), uy = Math.sin(phi), uz = Math.cos(phi) * Math.sin(th)
        const { push, color } = shape(ux, uy, uz)
        row.push(this.vertex(bone, cx + ux * (rx + push), cy + uy * (ry + push), cz + uz * (rz + push), color, j / lon, i / lat * 0.6, [[bone, 1]]))
      }
      this.seams.push([row[0], row[lon]])
      rows.push(row)
    }
    for (let i = 0; i < lat; i++) {
      for (let j = 0; j < lon; j++) {
        const p0 = rows[i][j], p1 = rows[i][j + 1], p2 = rows[i + 1][j], p3 = rows[i + 1][j + 1]
        this.idx.push(p0, p2, p1, p1, p2, p3)
      }
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4))
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4))
    g.setIndex(this.idx)
    g.computeVertexNormals()
    // Average normals across the duplicated u-seam so the shading has no visible line.
    const n = g.getAttribute('normal') as THREE.BufferAttribute
    for (const [a, b] of this.seams) {
      const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b)
      const l = Math.hypot(x, y, z) || 1
      n.setXYZ(a, x / l, y / l, z / l)
      n.setXYZ(b, x / l, y / l, z / l)
    }
    g.computeBoundingSphere()
    return g
  }
}

// --- palette (sRGB) ------------------------------------------------------------------------------------------
const SKIN: RGB = [0.66, 0.62, 0.56]
const SKIN_DIRTY: RGB = [0.36, 0.32, 0.27]
const BRUISE: RGB = [0.42, 0.38, 0.42]
const BLOOD: RGB = [0.24, 0.035, 0.025]
const DRIED: RGB = [0.22, 0.07, 0.045]
const HAIR: RGB = [0.055, 0.048, 0.042]
const SOCKET: RGB = [0.13, 0.09, 0.08]
const MOUTH: RGB = [0.1, 0.03, 0.025]
const TEETH: RGB = [0.62, 0.56, 0.42]
const EYE: RGB = [0.78, 0.77, 0.66]

interface KindLook { top: 'none' | 'gown' | 'jacket'; legs: 'rags' | 'trousers' | 'bare'; cloth: RGB; cloth2: RGB }
const LOOK: Record<ZombieKind, KindLook> = {
  gaunt: { top: 'none', legs: 'rags', cloth: [0.2, 0.18, 0.15], cloth2: [0.2, 0.18, 0.15] },
  patient: { top: 'gown', legs: 'bare', cloth: [0.5, 0.52, 0.46], cloth2: [0.5, 0.52, 0.46] },
  orderly: { top: 'jacket', legs: 'trousers', cloth: [0.13, 0.13, 0.135], cloth2: [0.17, 0.16, 0.14] },
}

function bodyGeometry(kind: ZombieKind, seed: number): THREE.BufferGeometry {
  const r = rng(seed)
  const g = new Builder(r)
  const look = LOOK[kind]
  // Skin colour with grime towards hands/feet, bruises and blood in patches decided by a hash of position.
  const hash = (x: number, y: number, z: number) => {
    const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed) * 43758.5453
    return h - Math.floor(h)
  }
  const blotch = (x: number, y: number, z: number, scale: number) => {
    // smooth-ish value noise from a few sines
    return 0.5 + 0.25 * Math.sin(x * scale + seed) * Math.sin(y * scale * 1.3 + 1.7) + 0.25 * Math.sin(z * scale * 0.9 + y * scale * 0.7 + seed * 0.3)
  }
  const skin = (dirt: number) => (_u: number, _v: number, x: number, y: number, z: number): RGB => {
    let c = shade(SKIN, 0.92 + hash(x, y, z) * 0.12)
    const b = blotch(x, y, z, 23)
    if (b > 0.72) c = mix(c, BRUISE, (b - 0.72) * 2.2)
    c = mix(c, SKIN_DIRTY, clamp01(dirt + (blotch(x + 3, y, z, 31) - 0.5) * 0.6))
    return c
  }
  const cloth = (base: RGB, bloody = 0.2) => (_u: number, _v: number, x: number, y: number, z: number): RGB => {
    let c = shade(base, 0.88 + hash(x, y, z) * 0.18)
    const b = blotch(x, y, z, 17)
    c = mix(c, shade(base, 0.45), clamp01((b - 0.5) * 1.6)) // grime
    // Old blood soaked in: soft-edged and brown rather than paint-red.
    const soak = clamp01((blotch(x + 7, y * 1.5, z, 9) - (1 - bloody)) / 0.12)
    c = mix(c, DRIED, soak * 0.8)
    return c
  }

  // --- torso ---------------------------------------------------------------------------------------------
  const torsoSkin = (base: (u: number, v: number, x: number, y: number, z: number) => RGB, ribs: boolean) =>
    (u: number, v: number, x: number, y: number, z: number): RGB => {
      let c = base(u, v, x, y, z)
      const a = u * Math.PI * 2, side = Math.abs(Math.cos(a)), front = Math.sin(a)
      if (ribs && y > 0.0 && y < 0.2 && side > 0.3 && front > -0.4) {
        const rib = Math.max(0, Math.sin(y * 62 + 1.2))
        c = shade(c, 1 - 0.28 * rib * rib)
      }
      if (ribs && front > 0.96 && y > 0.02 && y < 0.2) c = shade(c, 0.8) // sternum hollow
      if (front < -0.9) c = shade(c, 0.85 + 0.15 * Math.sin(y * 70)) // spine knuckles
      if (front > 0.3 && y < 0.25) c = mix(c, DRIED, 0.75 * clamp01((blotch(x, y * 2, z, 15) - 0.72) / 0.1)) // drool / wound streaks
      return c
    }
  g.tube([
    { y: -0.13, rx: 0.1, rz: 0.075 }, { y: -0.06, rx: 0.145, rz: 0.098 }, { y: 0.03, rx: 0.14, rz: 0.092 }, { y: 0.11, rx: 0.12, rz: 0.08 },
  ], { bone: B.hips, seg: 12, color: torsoSkin(skin(0.1), false), caps: [true, false], lumps: 0.003 })
  g.tube([
    { y: 0, rx: 0.12, rz: 0.08 }, { y: 0.08, rx: 0.112, rz: 0.07, cz: -0.008 }, { y: 0.2, rx: 0.128, rz: 0.082 },
  ], { bone: B.spine, seg: 12, color: torsoSkin(skin(0.05), false), blendFirst: 0.5, lumps: 0.002 })
  g.tube([
    { y: 0, rx: 0.13, rz: 0.085 }, { y: 0.07, rx: 0.152, rz: 0.1 }, { y: 0.15, rx: 0.168, rz: 0.104 },
    { y: 0.225, rx: 0.17, rz: 0.094 }, { y: 0.262, rx: 0.11, rz: 0.072 }, { y: 0.28, rx: 0.055, rz: 0.05 },
  ], { bone: B.chest, seg: 14, color: torsoSkin(skin(0.05), true), blendFirst: 0.5, lumps: 0.002 })
  // shoulder caps (on the upper arms so they move with them)
  for (const ua of [B.upperArmL, B.upperArmR]) {
    g.blob(ua, 0, -0.012, 0, 0.046, 0.044, 0.044, 5, 8, (_x, uy, _z) => ({ push: 0, color: shade(SKIN, 0.95 - uy * 0.05) }))
  }
  // neck: stringy
  g.tube([{ y: -0.02, rx: 0.05, rz: 0.048 }, { y: 0.05, rx: 0.04, rz: 0.042, cz: 0.005 }, { y: 0.11, rx: 0.045, rz: 0.05 }],
    { bone: B.neck, seg: 9, color: skin(0.08), blendFirst: 0.5 })

  // --- head ----------------------------------------------------------------------------------------------
  const dirs = {
    eyeL: [0.36, 0.14, 0.92], eyeR: [-0.36, 0.14, 0.92], cheekL: [0.62, -0.25, 0.74], cheekR: [-0.62, -0.25, 0.74],
    browL: [0.33, 0.3, 0.9], browR: [-0.33, 0.3, 0.9], nose: [0, -0.02, 1],
  }
  const near = (ux: number, uy: number, uz: number, d: number[], rad: number) => {
    const l = Math.hypot(d[0], d[1], d[2])
    const dot = (ux * d[0] + uy * d[1] + uz * d[2]) / l
    return clamp01((dot - Math.cos(rad)) / (1 - Math.cos(rad)))
  }
  const hairEdge = r() * 10
  g.blob(B.head, 0, 0.11, 0.008, 0.08, 0.11, 0.095, 11, 16, (ux, uy, uz) => {
    let push = 0
    let c = shade(SKIN, 0.95 + hash(ux, uy, uz) * 0.08)
    const eye = Math.max(near(ux, uy, uz, dirs.eyeL, 0.3), near(ux, uy, uz, dirs.eyeR, 0.3))
    push -= eye * 0.016
    c = mix(c, SOCKET, eye * 1.1 > 1 ? 1 : eye * 1.1)
    const cheek = Math.max(near(ux, uy, uz, dirs.cheekL, 0.32), near(ux, uy, uz, dirs.cheekR, 0.32))
    push -= cheek * 0.012
    c = mix(c, SKIN_DIRTY, cheek * 0.45)
    const brow = Math.max(near(ux, uy, uz, dirs.browL, 0.18), near(ux, uy, uz, dirs.browR, 0.18))
    push += brow * 0.007
    const nose = near(ux, uy, uz, dirs.nose, 0.16)
    push += nose * 0.016
    if (nose > 0.2 && uy < -0.05) c = mix(c, SOCKET, 0.6)
    // lower face tucks in behind the jaw; the mouth is dark where the jaw drops away
    if (uy < -0.3 && uz > 0.2) {
      push -= 0.02 * clamp01((-uy - 0.3) * 3)
      c = mix(c, MOUTH, clamp01((uz - 0.2) * 3))
    }
    if (uz > 0.6 && uy < -0.15 && uy > -0.32) c = mix(c, BLOOD, 0.6) // gore around the mouth
    // matted hair: top and back, ragged hairline, clumps
    const line = 0.2 + 0.08 * Math.sin(Math.atan2(uz, ux) * 7 + hairEdge) + 0.22 * Math.max(0, uz)
    if (uy > line || (uz < -0.25 && uy > -0.45 + 0.1 * Math.sin(ux * 9 + hairEdge))) {
      c = shade(HAIR, 0.8 + hash(ux * 3, uy, uz) * 0.6)
      push += 0.006 + 0.008 * hash(ux * 5, uy * 5, uz * 5)
    }
    return { push, color: c }
  })
  // eyes: small milky orbs set deep in the sockets
  for (const d of [dirs.eyeL, dirs.eyeR]) {
    const l = Math.hypot(d[0], d[1], d[2])
    g.blob(B.head, (d[0] / l) * 0.064, 0.11 + (d[1] / l) * 0.088, 0.008 + (d[2] / l) * 0.074, 0.011, 0.01, 0.009, 4, 6,
      () => ({ push: 0, color: EYE }))
  }
  // jaw: hinged at the jaw bone, runs forward and down to a narrow chin; teeth along its top front
  g.tube([
    { y: -0.01, rx: 0.052, rz: 0.016, cz: -0.004 }, { y: 0.03, rx: 0.047, rz: 0.016, cz: -0.014 },
    { y: 0.055, rx: 0.036, rz: 0.015, cz: -0.024 }, { y: 0.068, rx: 0.022, rz: 0.012, cz: -0.03 },
  ], {
    bone: B.jaw, axis: 'z', seg: 10, caps: [true, true],
    color: (u, v, x, y, z) => {
      const top = Math.sin(u * Math.PI * 2) > 0.75
      if (top && v > 0.55) return shade(TEETH, 0.8)
      if (top) return MOUTH
      return mix(skin(0.25)(u, v, x, y, z), BLOOD, v > 0.6 ? 0.4 : 0.1)
    },
  })

  // --- arms ----------------------------------------------------------------------------------------------
  for (const [ua, fa, hd, side] of [[B.upperArmL, B.foreArmL, B.handL, 1], [B.upperArmR, B.foreArmR, B.handR, -1]]) {
    g.tube([
      { y: 0.01, rx: 0.046, rz: 0.046 }, { y: -0.05, rx: 0.044, rz: 0.042 }, { y: -0.16, rx: 0.036, rz: 0.034 },
      { y: -0.26, rx: 0.033, rz: 0.03 }, { y: -0.3, rx: 0.031, rz: 0.029 },
    ], { bone: ua, seg: 9, color: skin(0.12), lumps: 0.002 })
    g.tube([
      { y: 0.0, rx: 0.033, rz: 0.03 }, { y: -0.06, rx: 0.035, rz: 0.031, cz: -0.004 }, { y: -0.2, rx: 0.025, rz: 0.021 }, { y: -0.27, rx: 0.022, rz: 0.017 },
    ], { bone: fa, seg: 8, color: skin(0.3), blendFirst: 0.5, lumps: 0.002 })
    // palm
    g.tube([{ y: 0.0, rx: 0.024, rz: 0.015 }, { y: -0.045, rx: 0.032, rz: 0.013 }, { y: -0.085, rx: 0.03, rz: 0.011 }],
      { bone: hd, seg: 8, color: skin(0.55), blendFirst: 0.5, caps: [false, true] })
    // long bony fingers, curled forward like claws
    for (let f = 0; f < 4; f++) {
      const fx = (-0.021 + f * 0.014) * side
      const len = [0.075, 0.088, 0.085, 0.07][f]
      const curl = 0.25 + r() * 0.2
      const rings: Ring[] = []
      for (let k = 0; k <= 4; k++) {
        const t = k / 4
        rings.push({ y: -0.08 - t * len, rx: 0.0075 - t * 0.003, rz: 0.0075 - t * 0.003, cx: fx, cz: Math.pow(t, 1.6) * len * curl * 1.4 })
      }
      g.tube(rings, { bone: hd, seg: 5, color: (u, v, x, y, z) => mix(skin(0.6)(u, v, x, y, z), SOCKET, v > 0.85 ? 0.7 : 0), caps: [false, true] })
    }
    // thumb
    g.tube([{ y: -0.02, rx: 0.009, rz: 0.009, cx: 0.024 * side, cz: 0.012 }, { y: -0.075, rx: 0.006, rz: 0.006, cx: 0.022 * side, cz: 0.04 }],
      { bone: hd, seg: 5, color: skin(0.55), caps: [false, true] })
  }

  // --- legs ----------------------------------------------------------------------------------------------
  for (const [th, sh, ft] of [[B.thighL, B.shinL, B.footL], [B.thighR, B.shinR, B.footR]]) {
    g.tube([
      { y: 0.03, rx: 0.074, rz: 0.074 }, { y: -0.08, rx: 0.067, rz: 0.068 }, { y: -0.3, rx: 0.05, rz: 0.052 }, { y: -0.45, rx: 0.046, rz: 0.048 },
    ], { bone: th, seg: 10, color: skin(0.15), lumps: 0.002 })
    g.tube([
      { y: 0.0, rx: 0.047, rz: 0.05 }, { y: -0.1, rx: 0.045, rz: 0.05, cz: -0.012 }, { y: -0.3, rx: 0.032, rz: 0.034 }, { y: -0.425, rx: 0.03, rz: 0.03 },
    ], { bone: sh, seg: 9, color: skin(0.4), blendFirst: 0.5, lumps: 0.002 })
    g.tube([
      { y: -0.05, rx: 0.034, rz: 0.03, cz: -0.03 }, { y: 0.02, rx: 0.042, rz: 0.03, cz: -0.04 }, { y: 0.11, rx: 0.044, rz: 0.018, cz: -0.055 },
      { y: 0.17, rx: 0.036, rz: 0.012, cz: -0.06 },
    ], { bone: ft, axis: 'z', seg: 8, color: skin(0.75), caps: [true, true], blendFirst: 0.3 })
  }

  // --- clothes -------------------------------------------------------------------------------------------
  const cl = cloth(look.cloth, kind === 'patient' ? 0.28 : 0.15)
  const cl2 = cloth(look.cloth2, 0.12)
  const thighSide = (a: number) => Math.cos(a) >= 0 ? B.thighL : B.thighR
  if (look.top !== 'none') {
    const pad = look.top === 'jacket' ? 0.018 : 0.014
    const open = look.top === 'gown' ? (a: number) => Math.sin(a) < -0.93 : undefined
    g.tube([
      { y: -0.02, rx: 0.13 + pad, rz: 0.085 + pad }, { y: 0.07, rx: 0.152 + pad, rz: 0.1 + pad }, { y: 0.15, rx: 0.17 + pad, rz: 0.106 + pad },
      { y: 0.22, rx: 0.168 + pad, rz: 0.097 + pad }, { y: 0.258, rx: 0.1 + pad * 0.6, rz: 0.072 + pad * 0.6 },
    ], { bone: B.chest, seg: 14, color: cl, holes: 0.014, skip: open, lumps: 0.004, step: 0.03 })
    g.tube([{ y: 0.0, rx: 0.123 + pad, rz: 0.083 + pad }, { y: 0.2, rx: 0.13 + pad, rz: 0.086 + pad }],
      { bone: B.spine, seg: 14, color: cl, holes: 0.012, skip: open, blendFirst: 0.5, lumps: 0.004, step: 0.03 })
    // hem: a jacket stops at the hips; a gown hangs to mid-thigh and follows the legs
    const gown = look.top === 'gown'
    const hips: Ring[] = gown
      ? [{ y: 0.11, rx: 0.135, rz: 0.095 }, { y: -0.06, rx: 0.16, rz: 0.115 }, { y: -0.2, rx: 0.175, rz: 0.125 }, { y: -0.36, rx: 0.18, rz: 0.13 }]
      : [{ y: 0.11, rx: 0.14, rz: 0.098 }, { y: -0.03, rx: 0.165, rz: 0.115 }, { y: -0.1, rx: 0.17, rz: 0.12 }]
    g.tube(hips, {
      bone: B.hips, seg: 14, color: cl, holes: 0.017, skip: open, hem: gown ? 0.09 : 0.04, lumps: 0.006, step: 0.03,
      weights: gown ? (k, a, n) => {
        const t = k / (n - 1)
        return t < 0.3 ? null : [[B.hips, 1 - 0.7 * t], [thighSide(a), 0.7 * t]]
      } : undefined,
    })
    // sleeves: short and torn on the gown, ragged to mid-forearm on the jacket
    for (const [ua, fa] of [[B.upperArmL, B.foreArmL], [B.upperArmR, B.foreArmR]]) {
      g.tube(gown
        ? [{ y: 0.03, rx: 0.058, rz: 0.056 }, { y: -0.1, rx: 0.052, rz: 0.05 }]
        : [{ y: 0.03, rx: 0.06, rz: 0.058 }, { y: -0.15, rx: 0.048, rz: 0.046 }, { y: -0.3, rx: 0.044, rz: 0.042 }],
      { bone: ua, seg: 9, color: cl, hem: 0.05, holes: 0.012, lumps: 0.003, step: 0.03 })
      if (!gown) g.tube([{ y: 0.0, rx: 0.044, rz: 0.042 }, { y: -0.12, rx: 0.04, rz: 0.036 }],
        { bone: fa, seg: 8, color: cl, hem: 0.06, holes: 0.024, blendFirst: 0.5, lumps: 0.003, step: 0.03 })
    }
  }
  if (look.legs !== 'bare') {
    const torn = look.legs === 'rags'
    g.tube([
      { y: 0.115, rx: 0.135, rz: 0.092 }, { y: 0.0, rx: 0.155, rz: 0.106 }, { y: -0.1, rx: 0.16, rz: 0.11 }, { y: -0.135, rx: 0.13, rz: 0.1 },
    ], { bone: B.hips, seg: 14, color: cl2, holes: torn ? 0.012 : 0.005, lumps: 0.004, step: 0.03 })
    for (const [th, sh] of [[B.thighL, B.shinL], [B.thighR, B.shinR]]) {
      g.tube([{ y: 0.06, rx: 0.088, rz: 0.088 }, { y: -0.15, rx: 0.077, rz: 0.077 }, { y: -0.45, rx: 0.063, rz: 0.064 }],
        { bone: th, seg: 10, color: cl2, holes: torn ? 0.019 : 0.007, blendFirst: 0.5, lumps: 0.005, step: 0.03 })
      const long = !torn || r() < 0.5
      g.tube(long
        ? [{ y: 0.0, rx: 0.063, rz: 0.066 }, { y: -0.2, rx: 0.06, rz: 0.062 }, { y: -0.36, rx: 0.058, rz: 0.058 }]
        : [{ y: 0.0, rx: 0.063, rz: 0.066 }, { y: -0.12, rx: 0.06, rz: 0.062 }],
      { bone: sh, seg: 10, color: cl2, holes: torn ? 0.024 : 0.007, hem: 0.07, blendFirst: 0.5, lumps: 0.005, step: 0.03 })
    }
  }
  return g.build()
}

/** Grime/skin detail map and a roughness map where blood and sweat stay wet. */
function detailTextures(): { map: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const size = 256
  const make = () => {
    const c = document.createElement('canvas')
    c.width = c.height = size
    return c
  }
  const color = make(), rough = make()
  const a = color.getContext('2d')!, b = rough.getContext('2d')!
  const r = rng(91)
  a.fillStyle = '#d6d2cc'
  a.fillRect(0, 0, size, size)
  b.fillStyle = '#d4d4d4' // ~0.83 roughness
  b.fillRect(0, 0, size, size)
  // pores and grit
  const img = a.getImageData(0, 0, size, size)
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * 38
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n
  }
  a.putImageData(img, 0, 0)
  // wrap-safe blotches: draw each 9 times offset by the tile size
  const tiled = (ctx: CanvasRenderingContext2D, draw: () => void) => {
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) { ctx.save(); ctx.translate(dx, dy); draw(); ctx.restore() }
  }
  for (let i = 0; i < 70; i++) {
    const x = r() * size, y = r() * size, rad = 4 + r() * 22, dark = r()
    const fill = dark < 0.55 ? `rgba(70,58,44,${0.12 + r() * 0.2})` : dark < 0.8 ? `rgba(120,112,128,${0.1 + r() * 0.15})` : `rgba(255,250,240,${0.08 + r() * 0.1})`
    tiled(a, () => {
      const gr = a.createRadialGradient(x, y, 0, x, y, rad)
      gr.addColorStop(0, fill)
      gr.addColorStop(1, 'rgba(0,0,0,0)')
      a.fillStyle = gr
      a.fillRect(x - rad, y - rad, rad * 2, rad * 2)
    })
  }
  // veins: thin dark blue-grey wandering lines
  a.lineWidth = 0.8
  for (let i = 0; i < 14; i++) {
    let x = r() * size, y = r() * size
    a.strokeStyle = `rgba(70,80,100,${0.18 + r() * 0.15})`
    a.beginPath()
    a.moveTo(x, y)
    for (let k = 0; k < 8; k++) { x += (r() - 0.5) * 18; y += r() * 10; a.lineTo(x, y) }
    a.stroke()
  }
  // scratches and dried / wet blood runs, mirrored into the roughness map as glossy
  for (let i = 0; i < 18; i++) {
    const x = r() * size, y = r() * size, len = 10 + r() * 40, w = 1 + r() * 3
    const wet = r() < 0.6
    const j1 = (r() - 0.5) * 6, j2 = (r() - 0.5) * 6, j3 = (r() - 0.5) * 4
    tiled(a, () => {
      a.strokeStyle = wet ? 'rgba(70,6,4,0.75)' : 'rgba(60,20,12,0.5)'
      a.lineWidth = w
      a.beginPath()
      a.moveTo(x, y)
      a.bezierCurveTo(x + j1, y + len * 0.4, x + j2, y + len * 0.7, x + j3, y + len)
      a.stroke()
    })
    if (wet) tiled(b, () => {
      b.strokeStyle = 'rgba(40,40,40,0.9)'
      b.lineWidth = w + 1
      b.beginPath()
      b.moveTo(x, y)
      b.lineTo(x, y + len)
      b.stroke()
    })
  }
  const map = new THREE.CanvasTexture(color)
  map.colorSpace = THREE.SRGBColorSpace
  const roughMap = new THREE.CanvasTexture(rough)
  for (const t of [map, roughMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = 2
  }
  return { map, rough: roughMap }
}

export interface ZombieAssets {
  geometry: Record<ZombieKind, THREE.BufferGeometry>
  material: THREE.MeshStandardMaterial
  dispose(): void
}

export function createZombieAssets(): ZombieAssets {
  const { map, rough } = detailTextures()
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, map, roughnessMap: rough, roughness: 1, metalness: 0, side: THREE.DoubleSide,
  })
  material.name = 'Bodycam zombie'
  const geometry = {
    gaunt: bodyGeometry('gaunt', 11),
    patient: bodyGeometry('patient', 23),
    orderly: bodyGeometry('orderly', 37),
  }
  return {
    geometry, material,
    dispose() {
      Object.values(geometry).forEach(g => g.dispose())
      material.dispose()
      map.dispose()
      rough.dispose()
    },
  }
}

export interface ZombieBody {
  root: THREE.Group
  mesh: THREE.SkinnedMesh
  bones: THREE.Bone[]
}

export function createZombieBody(assets: ZombieAssets, kind: ZombieKind): ZombieBody {
  const root = new THREE.Group()
  root.name = `Bodycam zombie (${kind})`
  const mesh = new THREE.SkinnedMesh(assets.geometry[kind], assets.material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  const bones = BONES.map((name, i) => {
    const b = new THREE.Bone()
    b.name = name
    b.position.fromArray(OFFSET[i] as [number, number, number])
    return b
  })
  for (let i = 0; i < BONE_COUNT; i++) {
    const p = PARENT[i]
    if (p < 0) mesh.add(bones[i])
    else bones[p].add(bones[i])
  }
  root.add(mesh)
  root.updateMatrixWorld(true)
  mesh.bind(new THREE.Skeleton(bones))
  // A loose fixed bound around the standing body; recomputed when a ragdoll comes to rest.
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0.1), 1.25)
  return { root, mesh, bones }
}
