// Head hair, part 1 (Step 39). The forge's hair is one MakeHuman mesh per style: a helmet with a hard, jagged
// hairline. Here every near character gets hair built from cards instead, grown at load over its own head:
//   a base cap: the scalp skin lifted a hair's width, coloured, its edge (the hairline) feathered;
//   three layers of cards over it (inner ones dense and nearly opaque, outer ones sparse strands), grown along a
//   style's flow (crown whorl, combed back to a tie, a centre part falling loose) and kept off the head and
//   shoulders; tails and braids for tied hair; a linen coif or a cap and veil (cloth) for those styles.
// The shader adds two shifted highlights along the strands (Kajiya-Kay) and darkens the roots. Everything is one
// alpha-cut draw (cloth is a second, opaque one). Phones get fewer, wider cards; far levels keep the forge's hair.
// Pure maths (hairline, masks, surface, strand growth, braids, budgets) is node-tested (hair.test.ts).
import * as THREE from 'three'
import type { TierName } from './tiers.ts'
import type { Tracker } from './memory.ts'
import { cutout, liveAa } from './post.ts'
import { scatter } from './finehair.ts'

export type HairStyle = 'cropped' | 'tied' | 'braided' | 'shaved' | 'balding' | 'coif' | 'windblown' | 'veiled'

interface StyleDef {
  /** Strand length on the head (m, scaled); free length past the scalp for loose hair. */
  len: number; loose: number
  /** How the hair lies: 'whorl' (out from the crown), 'back' (combed back to a tie), 'part' (a centre part). */
  flow: 'whorl' | 'back' | 'part'
  /** A tail at the nape (tied, braided): length (m, scaled), braid or not. */
  tail: number; braid: boolean
  /** Cards at all, the bald crown, cloth over the head. */
  cards: boolean; bald: boolean; cloth: '' | 'coif' | 'veil'
  /** Cap opacity (shaved: a stubble shadow), how far the hairline sits up (m, scaled), wind sideways. */
  capAlpha: number; hairlineUp: number; wind: number
}

// ---- tuning ----
export const HEAD_HAIR = {
  styles: {
    cropped: { len: 0.05, loose: 0, flow: 'whorl', tail: 0, braid: false, cards: true, bald: false, cloth: '', capAlpha: 1, hairlineUp: 0, wind: 0 },
    tied: { len: 0.2, loose: 0, flow: 'back', tail: 0.2, braid: false, cards: true, bald: false, cloth: '', capAlpha: 1, hairlineUp: 0, wind: 0 },
    braided: { len: 0.2, loose: 0, flow: 'back', tail: 0.3, braid: true, cards: true, bald: false, cloth: '', capAlpha: 1, hairlineUp: 0, wind: 0 },
    shaved: { len: 0, loose: 0, flow: 'whorl', tail: 0, braid: false, cards: false, bald: false, cloth: '', capAlpha: 0.55, hairlineUp: 0.004, wind: 0 },
    balding: { len: 0.035, loose: 0, flow: 'whorl', tail: 0, braid: false, cards: true, bald: true, cloth: '', capAlpha: 1, hairlineUp: 0.01, wind: 0 },
    coif: { len: 0, loose: 0, flow: 'whorl', tail: 0, braid: false, cards: false, bald: false, cloth: 'coif', capAlpha: 1, hairlineUp: 0, wind: 0 },
    windblown: { len: 0.1, loose: 0.24, flow: 'part', tail: 0, braid: false, cards: true, bald: false, cloth: '', capAlpha: 1, hairlineUp: 0, wind: 0.35 },
    veiled: { len: 0, loose: 0, flow: 'part', tail: 0, braid: false, cards: false, bald: false, cloth: 'veil', capAlpha: 1, hairlineUp: 0, wind: 0 },
  } as Record<HairStyle, StyleDef>,
  /** Who wears what (the colour is the recipe's makehuman.hair_color: hair.test.ts checks they agree). */
  cast: {
    player_man: ['cropped', '#2e2117'], player_woman: ['braided', '#4a2c1a'],
    survivor_carpenter: ['cropped', '#9a6a3a'], survivor_elder: ['balding', '#d0ccc4'], survivor_farmer: ['veiled', '#6e4a30'],
    survivor_healer: ['tied', '#1c1614'], survivor_smith: ['shaved', '#1a1412'], survivor_tanner: ['braided', '#100c0a'],
    watch_archer_1: ['coif', '#6a4a2a'], watch_archer_2: ['tied', '#120e0c'], watch_captain: ['tied', '#9a948c'],
    watch_crossbow_1: ['balding', '#5a5048'], watch_crossbow_2: ['coif', '#151110'], watch_spear_1: ['cropped', '#1e1612'],
    watch_spear_2: ['tied', '#8a5a34'], watch_spear_3: ['shaved', '#b08a5a'],
    dead_bloater: ['balding', '#4a3a2c'], dead_crawler: ['balding', '#8a847a'], dead_fevered: ['cropped', '#151110'],
    dead_leaper: ['shaved', '#0e0b0a'], dead_shambler_broad: ['cropped', '#151110'], dead_shambler_thin: ['windblown', '#3a2a1c'],
    dead_shambler_woman: ['windblown', '#5a3a22'], dead_shrieker: ['windblown', '#2a1e16'],
    // the stand-ins the village plays with until the cast moves in
    stand_villager: ['cropped', '#2e2117'], stand_dead_thin: ['windblown', '#3a2a1c'], stand_dead_heavy: ['balding', '#4a3a2c'],
    stand_dead_runner: ['shaved', '#151110'], stand_dead_crawler: ['balding', '#8a847a'],
  } as Record<string, [HairStyle, string]>,
  /** The hairline: height above the eyes (m, scaled) by angle round the head from the front (rad, either side). */
  hairline: [[0, 0.058], [0.45, 0.056], [0.85, 0.04], [1.15, 0.03], [1.3, 0.0], [1.42, 0.03], [2.05, 0.03], [2.35, -0.03], [2.7, -0.06], [Math.PI, -0.075]] as [number, number][],
  /** The head's middle behind the eyes (m, scaled), the hairline's soft edge, the crown whorl (from the eyes). */
  centreBack: 0.085, feather: 0.007, whorl: [-0.012, 0.115, -0.1] as [number, number, number],
  /** Where tied hair gathers (from the eyes, m, scaled). */
  gather: [0, 0.005, -0.175] as [number, number, number],
  /** Card layers: lift off the scalp (m, scaled), card width (m, scaled), which strip of the texture (0 dense, 1 sparse). */
  layers: [{ lift: 0.0035, width: 0.016, strip: 0 }, { lift: 0.0085, width: 0.014, strip: 0 }, { lift: 0.0135, width: 0.011, strip: 1 }],
  /** Per tier: cards per layer (every style the same count), segments per 10 cm (3 to maxSegs a card), width x. */
  tiers: {
    medium: { cards: [100, 70, 0], segPer10cm: 5, maxSegs: 5, widthMul: 1.5 },
    high: { cards: [120, 100, 70], segPer10cm: 8, maxSegs: 9, widthMul: 1 },
    ultra: { cards: [170, 150, 120], segPer10cm: 11, maxSegs: 12, widthMul: 0.85 },
  } as Partial<Record<TierName, { cards: number[]; segPer10cm: number; maxSegs: number; widthMul: number }>>,
  /** Cap lift (m, scaled), root shade (multiplier at the root), alpha cut without coverage. */
  capLift: 0.0009, rootDark: 0.55, cut: 0.42,
  /** Strand highlights: shift along the normal, exponent and strength of the white and the tinted lobe. */
  kk: { shift1: -0.08, shift2: 0.12, exp1: 120, exp2: 30, str1: 0.05, str2: 0.1 },
  rough: 0.62,
  /** Sky / room reflections on hair (strands shade each other: far less than on a smooth surface). */
  envLight: 0.2,
  /** The dead: hair duller and greyer. */
  deadDull: 0.85,
  /** The dead's hair: bald patches (share of the scalp; per cast id, else deadLoss), patch size (m), matted cards
   *  (lift and width multipliers), dirt (a shade per lock, darker to lighter). */
  loss: { dead_crawler: 0.35, dead_shrieker: 0.3, stand_dead_crawler: 0.35 } as Record<string, number>, deadLoss: 0.15,
  patchSize: 0.028, mattedLift: 0.55, mattedWidth: 0.75, dirt: [0.45, 0.85] as [number, number],
  /** Wet hair (rain): colour multiplier, roughness, extra highlight, clumping (alpha^(1 + clump)); soaking and
   *  drying times (s). */
  wet: { dark: 0.55, rough: 0.3, shine: 1.5, clump: 1.2, soak: 25, dry: 150 },
  /** Loose hair: how much wider a card is at its tip than at its root (a lock spreads as it falls). */
  looseSpread: 1.6,
  /** Loose hair: alpha multiplier per layer (locks hang as sheets; without it they look sheer). */
  looseBoost: [2.4, 1.8, 1.3],
  /** Cloth: linen colour, lift off the skin (m, scaled), veil columns per tier, veil length below the crown. */
  linen: 0xcfc4a8, linenDead: 0x8a7f66, clothLift: 0.003, veilCols: { medium: 14, high: 22, ultra: 30 } as Partial<Record<TierName, number>>, veilLen: 0.36,
}
// ----------------

type V3 = [number, number, number]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const len = (a: V3) => Math.hypot(a[0], a[1], a[2])
const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const sstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** A small seeded random. */
export function hrng(seed: number): () => number {
  let s = (seed >>> 0) || 7
  return () => { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x297a2d39) >>> 0; s ^= s >>> 12; return (s >>> 0) / 4294967296 }
}

/** The hairline's height above the eyes (m, unscaled) at an angle round the head from the front. */
export function hairlineAt(az: number, o = HEAD_HAIR): number {
  const a = Math.min(Math.PI, Math.abs(az)), h = o.hairline
  for (let i = 1; i < h.length; i++) if (a <= h[i][0]) { const t = (a - h[i - 1][0]) / (h[i][0] - h[i - 1][0]); return h[i - 1][1] + (h[i][1] - h[i - 1][1]) * t }
  return h[h.length - 1][1]
}

/** How much hair grows at a point (0..1), from its offset to the eye midpoint (x across, y up, z forward; m). */
export function scalpMask(d: V3, s: number, style: HairStyle, o = HEAD_HAIR): number {
  const st = o.styles[style]
  const az = Math.atan2(d[0], d[2] + o.centreBack * s)
  const h = (hairlineAt(az, o) + st.hairlineUp) * s
  let m = sstep(h - o.feather * s, h + o.feather * s, d[1])
  if (st.bald) {
    // a horseshoe: the top and front go, the sides and the back below the crown stay
    const top = sstep(0.05 * s, 0.07 * s, d[1]) * (1 - sstep(2.3, 2.75, Math.abs(az)) * (1 - sstep(0.085 * s, 0.105 * s, d[1])))
    m *= 1 - top
  }
  return m
}

/** Smooth value noise in 0..1 (cells `size` across): the dead's bald patches. */
export function patchNoise(p: V3, size: number, seed = 1): number {
  const h = (x: number, y: number, z: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 17.3) * 43758.5453; return v - Math.floor(v) }
  const q = [p[0] / size, p[1] / size, p[2] / size], f = q.map(Math.floor), t = q.map((v, i) => { const u = v - f[i]; return u * u * (3 - 2 * u) })
  let out = 0
  for (let dx = 0; dx < 2; dx++) for (let dy = 0; dy < 2; dy++) for (let dz = 0; dz < 2; dz++) {
    const w = (dx ? t[0] : 1 - t[0]) * (dy ? t[1] : 1 - t[1]) * (dz ? t[2] : 1 - t[2])
    out += w * h(f[0] + dx, f[1] + dy, f[2] + dz)
  }
  return out
}

/** Nearest-point queries on a cloud of surface points with normals (a uniform grid). */
export class Surface {
  readonly cell: number
  private readonly P: Float32Array
  private readonly N: Float32Array
  private readonly grid = new Map<string, number[]>()
  constructor(P: Float32Array, N: Float32Array, cell: number) {
    this.P = P; this.N = N; this.cell = cell
    for (let i = 0; i < P.length / 3; i++) {
      const k = this.key(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])
      let b = this.grid.get(k)
      if (!b) { b = []; this.grid.set(k, b) }
      b.push(i)
    }
  }
  private key(x: number, y: number, z: number) { return `${Math.floor(x / this.cell)},${Math.floor(y / this.cell)},${Math.floor(z / this.cell)}` }
  /** The nearest point within one cell's reach (or null) with its normal. */
  nearest(p: V3): { q: V3; n: V3; d: number } | null {
    const cx = Math.floor(p[0] / this.cell), cy = Math.floor(p[1] / this.cell), cz = Math.floor(p[2] / this.cell)
    let best = -1, bd = Infinity
    for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) for (let z = cz - 1; z <= cz + 1; z++) {
      const b = this.grid.get(`${x},${y},${z}`)
      if (b) for (const i of b) { const d = (this.P[i * 3] - p[0]) ** 2 + (this.P[i * 3 + 1] - p[1]) ** 2 + (this.P[i * 3 + 2] - p[2]) ** 2; if (d < bd) { bd = d; best = i } }
    }
    if (best < 0) return null
    return { q: [this.P[best * 3], this.P[best * 3 + 1], this.P[best * 3 + 2]], n: [this.N[best * 3], this.N[best * 3 + 1], this.N[best * 3 + 2]], d: Math.sqrt(bd) }
  }
  /** Push a point out to at least `lift` above the surface (along the nearest normal). */
  keepOut(p: V3, lift: number): { p: V3; n: V3 | null } {
    const h = this.nearest(p)
    if (!h) return { p, n: null }
    const above = dot(sub(p, h.q), h.n)
    return { p: above < lift ? add(p, mul(h.n, lift - above)) : p, n: h.n }
  }
}

/** The way hair lies at a point (unit, before keeping to the surface). `e` = the eye midpoint. */
export function flowAt(p: V3, e: V3, s: number, style: HairStyle, o = HEAD_HAIR): V3 {
  const st = o.styles[style], d = sub(p, e)
  if (st.flow === 'back') {
    const g = add(e, mul(o.gather as V3, s))
    return norm(add(norm(sub(g, p)), [0, -0.15, 0]))
  }
  if (st.flow === 'part') {
    // a centre part: away from the midline, then down
    const side = d[0] >= 0 ? 1 : -1
    return norm([side * 0.75, -0.55, -0.45 + Math.max(0, d[2] + 0.02 * s) * -6 / s])
  }
  // whorl: out from the crown, the front swept a little to the side and forward, the back down
  const w = add(e, mul(o.whorl as V3, s))
  let v = norm(sub(p, w))
  if (d[2] > -0.04 * s) v = norm(add(v, [0.35, 0, 0.25]))
  return norm(add(v, [0, -0.35, 0]))
}

/** One strand from a root: points, the surface normal at each, the strand direction at each. Short hair keeps to
 *  the surface `lift` above it; long hair, once off the scalp, falls (gravity, wind) and is kept off the body. */
export function growStrand(root: V3, rootN: V3, e: V3, s: number, style: HairStyle, surf: Surface, lift: number, length: number, segs: number, rnd: () => number, o = HEAD_HAIR): { p: V3[]; n: V3[]; t: V3[] } {
  const st = o.styles[style]
  const p: V3[] = [add(root, mul(rootN, lift))], n: V3[] = [rootN], t: V3[] = []
  const step = length / segs
  let dir = flowAt(root, e, s, style, o)
  const jitter: V3 = [(rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.2, (rnd() - 0.5) * 0.4]
  let free = false
  for (let k = 0; k < segs; k++) {
    const cur = p[k]
    const h = surf.nearest(cur)
    const onHead = !!h && h.d < 0.03 * s && (h.q[1] > e[1] - 0.09 * s)
    let want = add(flowAt(cur, e, s, style, o), mul(jitter, 0.5))
    if (!onHead || free) {
      free = true
      want = norm(add(mul(dir, 0.55), [st.wind * (cur[0] >= e[0] ? 1 : -1) * 0.5, -1.2, -0.12]))
    }
    if (h && !free) want = norm(sub(want, mul(h.n, dot(want, h.n)))) // along the surface
    dir = norm(add(mul(dir, 0.5), mul(want, 0.5)))
    let next = add(cur, mul(dir, step))
    const k2 = surf.keepOut(next, lift)
    next = k2.p
    // hair that lies on the head stops where the hair stops (no fringe sliding down the forehead or the nape)
    if (!free && !st.loose && k > 0 && scalpMask(sub(next, e), s, style, o) < 0.25) break
    t.push(norm(sub(next, cur)))
    p.push(next); n.push(k2.n ?? n[k])
  }
  t.push(t[t.length - 1] ?? flowAt(root, e, s, style, o))
  return { p, n, t }
}

/** Points along a braid of three strands round an axis: strand j's centre at each axis sample. */
export function braidPath(axis: V3[], side: V3, radius: number, period: number, j: number): V3[] {
  const out: V3[] = []
  let along = 0
  for (let i = 0; i < axis.length; i++) {
    if (i) along += len(sub(axis[i], axis[i - 1]))
    const fwd = norm(sub(axis[Math.min(axis.length - 1, i + 1)], axis[Math.max(0, i - 1)]))
    const u = norm(sub(side, mul(fwd, dot(side, fwd)))), w = cross(fwd, u)
    const ph = (along / period) * Math.PI * 2 + (j * Math.PI * 2) / 3
    // a three-strand plait: each strand swings side to side twice as fast as it goes front to back
    const r = radius * (1 - 0.35 * (i / (axis.length - 1)))
    out.push(add(axis[i], add(mul(u, Math.sin(ph) * r), mul(w, Math.sin(2 * ph) * r * 0.45))))
  }
  return out
}

/** Triangles a style costs on a tier (cards and tails; the cap and cloth are counted by the caller). */
export function cardTriangles(style: HairStyle, tier: TierName, o = HEAD_HAIR): number {
  const st = o.styles[style], tt = o.tiers[tier]
  if (!tt || !st.cards) return 0
  const segs = (l: number) => Math.min(tt.maxSegs, Math.max(3, Math.round((l / 0.1) * tt.segPer10cm)))
  const per = segs(Math.min(st.len, 0.12) + st.loose)
  let tris = tt.cards.reduce((a, b) => a + b, 0) * per * 2
  if (st.tail) tris += 6 * Math.min(tt.maxSegs * 2, Math.max(4, Math.round((st.tail / 0.1) * tt.segPer10cm))) * 2
  return tris
}

// ---------------------------------------------------------------- three side

let atlas: THREE.DataTexture | null = null
let weave: THREE.DataTexture | null = null

/** Two strips of strands side by side: dense (inner cards and the cap) on the left, sparse on the right. RGB is a
 *  per-strand shade (for the highlight's break-up), alpha the coverage. */
function hairAtlas(): THREE.DataTexture {
  if (atlas) return atlas
  const W = 128, H = 256, px = new Uint8Array(W * H * 4), r = hrng(11)
  for (const [x0, x1, n] of [[0, 64, 26], [64, 128, 12]] as [number, number, number][]) {
    for (let y = 0; y < H; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * 4; px[i] = px[i + 1] = px[i + 2] = 200 }
    for (let k = 0; k < n; k++) {
      const cx0 = x0 + ((k + r()) / n) * (x1 - x0), wv = 0.4 + r() * 0.9, shade = 150 + r() * 105, end = 0.75 + r() * 0.25, wob = r() * 6
      for (let y = 0; y < H; y++) {
        const v = y / (H - 1)
        if (v > end) break
        const taper = 1 - v / end
        const cx = cx0 + Math.sin(v * 7 + wob) * 1.2
        for (let x = Math.max(x0, Math.floor(cx - 3)); x < Math.min(x1, Math.ceil(cx + 3)); x++) {
          const a = Math.max(0, 1 - Math.abs(x + 0.5 - cx) / (wv * (0.5 + 0.5 * taper) + 0.35)) * Math.min(1, taper * 4)
          const i = (y * W + x) * 4
          if (a * 255 > px[i + 3]) { px[i + 3] = Math.round(a * 255); px[i] = px[i + 1] = px[i + 2] = Math.round(shade) }
        }
      }
    }
    // the dense strip: a little coverage between strands too (inner cards read as a mass)
    if (x0 === 0) for (let y = 0; y < H; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * 4; px[i + 3] = Math.max(px[i + 3], Math.round(92 * (1 - y / H))) } // below the cut (0.42): fills under MSAA coverage, no solid blocks under an alpha test
  }
  atlas = new THREE.DataTexture(px, W, H, THREE.RGBAFormat)
  atlas.wrapS = THREE.ClampToEdgeWrapping; atlas.wrapT = THREE.ClampToEdgeWrapping
  atlas.magFilter = THREE.LinearFilter; atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.generateMipmaps = true
  atlas.colorSpace = THREE.NoColorSpace
  atlas.needsUpdate = true
  return atlas
}

/** A small linen weave (tiles). */
function weaveTex(): THREE.DataTexture {
  if (weave) return weave
  const S = 64, px = new Uint8Array(S * S * 4), r = hrng(5)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const warp = (x % 4) < 2 ? 1 : 0, weft = (y % 4) < 2 ? 1 : 0, over = (Math.floor(x / 4) + Math.floor(y / 4)) % 2
    const v = 214 + (over ? warp : weft) * 16 - 8 + (r() - 0.5) * 14
    const i = (y * S + x) * 4
    px[i] = px[i + 1] = px[i + 2] = Math.max(0, Math.min(255, Math.round(v))); px[i + 3] = 255
  }
  weave = new THREE.DataTexture(px, S, S, THREE.RGBAFormat)
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping
  weave.magFilter = THREE.LinearFilter; weave.minFilter = THREE.LinearMipmapLinearFilter; weave.generateMipmaps = true
  weave.colorSpace = THREE.SRGBColorSpace
  weave.needsUpdate = true
  return weave
}

/** Free the shared textures (world dispose). */
export function disposeHeadHair(): void { atlas?.dispose(); atlas = null; weave?.dispose(); weave = null }

/** How wet all hair is (0..1): darker, clumped, shinier. One value for everyone (it's the weather). */
export const HAIR_WET = { value: 0 }
export function setHairWet(v: number): void { HAIR_WET.value = Math.max(0, Math.min(1, v)) }

/** Hair shadows cut by the strands' alpha (under coverage the material has no alpha test, so the shadow pass
 *  would draw whole cards: dark blocks on the face). */
export function hairShadows(mesh: THREE.Mesh, t: Tracker, cut = 0.5): void {
  // (three copies the main material's alphaTest (0 under coverage) onto these each time: the cut lives in the shader)
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: hairAtlas() })
  const dist = new THREE.MeshDistanceMaterial({ map: hairAtlas() })
  for (const m of [depth, dist]) {
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', `if ( diffuseColor.a < ${cut.toFixed(3)} ) discard;`) }
    m.customProgramCacheKey = () => 'bfhaircut' + cut
  }
  mesh.customDepthMaterial = depth
  mesh.customDistanceMaterial = dist
  t.track(depth); t.track(dist)
}

/** The card hair material (head hair and beards). */
export function hairMaterial(color: THREE.Color, o = HEAD_HAIR): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color, map: hairAtlas(), roughness: o.rough, metalness: 0, side: THREE.DoubleSide, envMapIntensity: o.envLight })
  mat.name = 'bf_headhair'
  cutout(mat, liveAa, o.cut)
  const prev = mat.onBeforeCompile
  const k = o.kk
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r)
    sh.uniforms.bfHairWet = HAIR_WET
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 hairT;\nattribute float hairA;\nattribute float hairS;\nvarying vec3 vHairT;\nvarying float vHairA;\nvarying float vHairS;')
      .replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
        vec3 bfHT = hairT;
        #ifdef USE_SKINNING
          bfHT = ( skinMatrix * vec4( bfHT, 0.0 ) ).xyz;
        #endif
        vHairT = normalize( ( modelViewMatrix * vec4( bfHT, 0.0 ) ).xyz );
        vHairA = hairA;
        vHairS = hairS;`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHairT;\nvarying float vHairA;\nvarying float vHairS;\nuniform float bfHairWet;\nfloat bfStrand = 1.0;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix( roughnessFactor, ${o.wet.rough.toFixed(3)}, bfHairWet );`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        bfStrand = sampledDiffuseColor.r;
        diffuseColor.rgb = diffuse * vHairS * mix( 1.0, ${o.wet.dark.toFixed(3)}, bfHairWet ) * mix( 0.75, 1.15, bfStrand ) * mix( ${o.rootDark.toFixed(3)}, 1.0, smoothstep( 0.0, 0.4, vMapUv.y ) );
        diffuseColor.a = vHairA > 3.5 ? diffuseColor.a : pow( diffuseColor.a, 1.0 + ${o.wet.clump.toFixed(2)} * bfHairWet );
        // the cap (hairA 4..5) is its own coverage, the hairline feathered by it; cards use the strands' alpha times
        // hairA (above 1 for loose locks, which hang as sheets and would otherwise look sheer)
        diffuseColor.a = vHairA > 3.5 ? clamp( ( vHairA - 4.5 ) * 2.6 + 0.5 + ( diffuseColor.a - 0.45 ) * 0.9, 0.0, 1.0 ) : min( 1.0, diffuseColor.a * vHairA );`)
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
        void RE_Direct_Hair( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
          RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
          vec3 T = normalize( vHairT );
          vec3 H = normalize( directLight.direction + geometryViewDir );
          vec3 T1 = normalize( T + ${k.shift1.toFixed(3)} * geometryNormal ), T2 = normalize( T + ${k.shift2.toFixed(3)} * geometryNormal );
          float d1 = dot( T1, H ), d2 = dot( T2, H );
          float s1 = pow( sqrt( max( 0.0, 1.0 - d1 * d1 ) ), ${k.exp1.toFixed(1)} );
          float s2 = pow( sqrt( max( 0.0, 1.0 - d2 * d2 ) ), ${k.exp2.toFixed(1)} );
          float wrap = saturate( dot( geometryNormal, directLight.direction ) * 0.5 + 0.5 );
          reflectedLight.directSpecular += directLight.color * wrap * ( 1.0 + ${o.wet.shine.toFixed(2)} * bfHairWet ) * ( ${k.str1.toFixed(3)} * s1 * ( 0.6 + 0.8 * bfStrand ) + ${k.str2.toFixed(3)} * s2 * material.diffuseColor );
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_Hair`)
  }
  const key = mat.customProgramCacheKey.bind(mat)
  mat.customProgramCacheKey = () => key() + '|bfheadhair'
  return mat
}

function clothMaterial(color: THREE.Color): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color, map: weaveTex(), roughness: 0.92, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.5 })
  mat.name = 'bf_headcloth'
  // coverage per vertex (hairA): the edge is where it crosses one half
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float hairA;\nvarying float vHairA;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHairA = hairA;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHairA;').replace('#include <alphatest_fragment>', 'diffuseColor.a = vHairA;\n#include <alphatest_fragment>')
  }
  mat.customProgramCacheKey = () => 'bf_headcloth'
  return mat
}

export interface Build { p: number[]; n: number[]; uv: number[]; t: number[]; a: number[]; s: number[]; i: number[]; w: number[] }
export const newBuild = (): Build => ({ p: [], n: [], uv: [], t: [], a: [], s: [], i: [], w: [] })

/** A card along a strand: width direction flat on the surface (across the strand), tapering to the tip. */
export function card(b: Build, st: { p: V3[]; n: V3[]; t: V3[] }, width: number, u0: number, u1: number, wHead: (p: V3) => number, twist = 0, spread = 0, shade = 1, boost = 1): void {
  const base = b.p.length / 3, m = st.p.length
  for (let k = 0; k < m; k++) {
    const v = k / (m - 1)
    let side = norm(cross(st.t[k], st.n[k]))
    if (twist) side = norm(add(mul(side, Math.cos(twist)), mul(st.n[k], Math.sin(twist))))
    const w = width * (spread ? 1 + spread * v : 1 - 0.55 * v) * 0.5
    for (const sgn of [-1, 1]) {
      const q = add(st.p[k], mul(side, sgn * w))
      b.p.push(q[0], q[1], q[2]); b.n.push(st.n[k][0], st.n[k][1], st.n[k][2]); b.t.push(st.t[k][0], st.t[k][1], st.t[k][2])
      b.uv.push(sgn < 0 ? u0 : u1, v); b.a.push(boost); b.s.push(shade); b.w.push(wHead(q))
    }
    if (k) { const a = base + (k - 1) * 2; b.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
  }
}

export interface HeadHair { style: HairStyle; hair: THREE.SkinnedMesh | null; cloth: THREE.SkinnedMesh | null; tris: number }

/** Build card hair for a character (Medium and up). `id` picks the style and colour (HEAD_HAIR.cast). The forge's
 *  hair mesh at full detail is hidden; the lighter levels keep theirs. Safe to call again (does nothing). */
export function applyHeadHair(root: THREE.Object3D, id: string, tier: TierName, t: Tracker, opts: { dead?: boolean; seed?: number } = {}, o = HEAD_HAIR): HeadHair | null {
  const tt = o.tiers[tier], entry = o.cast[id]
  if (!tt || !entry) return null
  const [style, hex] = entry, st = o.styles[style]
  // the full-detail skins (the hero's face is its own mesh), eyes and the forge hair
  let face: THREE.SkinnedMesh | null = null, eyes: THREE.Mesh | null = null
  const skins: THREE.SkinnedMesh[] = [], forgeHair: THREE.Mesh[] = [], clothes: THREE.SkinnedMesh[] = []
  root.traverse((x) => {
    const m = x as THREE.SkinnedMesh
    if (!m.isMesh) return
    const name = (m.material as THREE.Material).name
    if (/_(lod|far)$/.test(m.name)) return // the lighter levels keep the forge's hair
    if (name === 'mh_skin_face') face = m
    else if (name === 'mh_skin' && m.isSkinnedMesh) skins.push(m)
    else if (/eyes_ball|fire_eyes/.test(name) && !eyes) eyes = m
    else if (name === 'fire_hair') forgeHair.push(m)
    else if (name === 'mh_outfit' && m.isSkinnedMesh) clothes.push(m)
  })
  const fm = (face ?? skins[0] ?? null) as THREE.SkinnedMesh | null
  if (!fm || !eyes || fm.userData.bfHeadHair) return null
  fm.userData.bfHeadHair = true
  const eg = (eyes as THREE.Mesh).geometry
  eg.computeBoundingBox()
  const eb = eg.boundingBox!
  const e: V3 = [(eb.min.x + eb.max.x) / 2, (eb.min.y + eb.max.y) / 2, (eb.min.z + eb.max.z) / 2]
  const s = ((eb.max.x - eb.min.x) - (eb.max.y - eb.min.y)) / 0.063
  const skel = fm.skeleton
  const headI = skel.bones.findIndex((b) => /^head$/i.test(b.name))
  const chestI = skel.bones.findIndex((b) => b.name === 'spine_03')
  if (headI < 0) return null
  // the forge hair on the full-detail level draws nothing from now on (not userData.hidden: the .lod / .far levels,
  // loading later, would copy that and go bald)
  for (const h of forgeHair) h.geometry.setDrawRange(0, 0)
  // ---- the surface: head, neck, shoulders and the clothes on them (bind pose)
  const pts: number[] = [], nrm: number[] = []
  const take = (m: THREE.Mesh) => {
    const P = m.geometry.getAttribute('position'), N = m.geometry.getAttribute('normal')
    if (!P || !N) return
    for (let i = 0; i < P.count; i++) {
      const y = P.getY(i)
      if (y < e[1] - 0.42 * s || Math.abs(P.getX(i) - e[0]) > 0.3 * s) continue
      pts.push(P.getX(i), y, P.getZ(i)); nrm.push(N.getX(i), N.getY(i), N.getZ(i))
    }
  }
  take(fm); for (const m of skins) if (m !== fm) take(m); for (const m of clothes) take(m)
  const surf = new Surface(new Float32Array(pts), new Float32Array(nrm), 0.012 * s)
  // ---- the scalp: the face/skin triangles where hair grows
  const P = fm.geometry.getAttribute('position'), Nn = fm.geometry.getAttribute('normal'), I = fm.geometry.index
  if (!I) return null
  const PP = new Float32Array(P.count * 3)
  for (let i = 0; i < P.count; i++) { PP[i * 3] = P.getX(i); PP[i * 3 + 1] = P.getY(i); PP[i * 3 + 2] = P.getZ(i) }
  const mask = new Float32Array(P.count)
  for (let i = 0; i < P.count; i++) mask[i] = scalpMask([PP[i * 3] - e[0], PP[i * 3 + 1] - e[1], PP[i * 3 + 2] - e[2]], s, style, o)
  // the dead lose hair in patches (value noise: about `loss` of the scalp goes bare)
  const loss = opts.dead ? (o.loss[id] ?? o.deadLoss) : 0
  if (loss > 0) for (let i = 0; i < P.count; i++) mask[i] *= sstep(loss - 0.06, loss + 0.06, patchNoise([PP[i * 3], PP[i * 3 + 1], PP[i * 3 + 2]], o.patchSize * s, opts.seed ?? 1))
  const ix = I.array
  const rnd = hrng(opts.seed ?? 1)
  const wHead = (q: V3) => chestI < 0 ? 1 : sstep(e[1] - 0.2 * s, e[1] - 0.13 * s, q[1])
  const color = new THREE.Color(hex)
  if (opts.dead) color.lerp(new THREE.Color(0x6a665e), 1 - o.deadDull).multiplyScalar(0.85)
  const out: HeadHair = { style, hair: null, cloth: null, tris: 0 }
  const b = newBuild()
  // ---- the base cap: scalp triangles lifted, the hairline feathered (shaved: a stubble shadow)
  if (!st.cloth) {
    const map = new Map<number, number>()
    const vtx = (v: number) => {
      let k = map.get(v)
      if (k !== undefined) return k
      k = b.p.length / 3; map.set(v, k)
      const n: V3 = [Nn.getX(v), Nn.getY(v), Nn.getZ(v)]
      const p: V3 = add([PP[v * 3], PP[v * 3 + 1], PP[v * 3 + 2]], mul(n, o.capLift * s))
      const f = flowAt(p, e, s, style, o)
      const az = Math.atan2(p[0] - e[0], p[2] - e[2] + o.centreBack * s)
      b.p.push(...p); b.n.push(...n); b.t.push(...f)
      b.uv.push(0.02 + ((az / Math.PI + 1) * 6 % 1) * 0.46, 0.45 + ((p[1] - e[1]) / (0.05 * s)) % 0.5)
      b.a.push(4 + mask[v] * st.capAlpha); b.s.push(1); b.w.push(1)
      return k
    }
    for (let t3 = 0; t3 < ix.length; t3 += 3) {
      const a = ix[t3], c = ix[t3 + 1], d = ix[t3 + 2]
      if (Math.max(mask[a], mask[c], mask[d]) < 0.02) continue
      b.i.push(vtx(a), vtx(c), vtx(d))
    }
  }
  // ---- cards: three layers grown from roots on the scalp
  if (st.cards) {
    const hairLen = Math.min(st.len, 0.12) * s + st.loose * s
    const segs = Math.min(tt.maxSegs, Math.max(3, Math.round((hairLen / s / 0.1) * tt.segPer10cm)))
    o.layers.forEach((L, li) => {
      const count = tt.cards[li] ?? 0
      if (!count) return
      const roots = scatter(PP, ix, (t3) => Math.min(mask[ix[t3 * 3]], mask[ix[t3 * 3 + 1]], mask[ix[t3 * 3 + 2]]) > 0.6 ? 1 : 0, count, (opts.seed ?? 1) * 31 + li)
      for (const r0 of roots) {
        const [a, c, d] = [ix[r0.tri * 3], ix[r0.tri * 3 + 1], ix[r0.tri * 3 + 2]]
        const at = (k: number) => PP[a * 3 + k] * r0.b[0] + PP[c * 3 + k] * r0.b[1] + PP[d * 3 + k] * r0.b[2]
        const root: V3 = [at(0), at(1), at(2)]
        const rn = norm([Nn.getX(a) + Nn.getX(c) + Nn.getX(d), Nn.getY(a) + Nn.getY(c) + Nn.getY(d), Nn.getZ(a) + Nn.getZ(c) + Nn.getZ(d)])
        // strands toward the tie stop at the gather point; others by the style's length (a little varied)
        let length = hairLen * (0.75 + rnd() * 0.4)
        if (st.flow === 'back') length = Math.min(length, len(sub(add(e, mul(o.gather as V3, s)), root)) * 1.05)
        const matted = opts.dead ? o.mattedLift : 1
        const strand = growStrand(root, rn, e, s, style, surf, L.lift * s * matted, length, segs, rnd, o)
        const u0 = L.strip ? 0.52 : 0.02, u1 = L.strip ? 0.98 : 0.48
        // loose hair fans out as it falls (one card stands for a lock that spreads); short hair tapers
        // the dead: matted locks (narrower, flatter, stuck together) in uneven dirt
        const shade = opts.dead ? o.dirt[0] + rnd() * (o.dirt[1] - o.dirt[0]) : 1
        card(b, strand, L.width * s * tt.widthMul * (0.8 + rnd() * 0.4) * (opts.dead ? o.mattedWidth : 1), st.loose ? 0.02 : u0, st.loose ? 0.48 : u1, wHead, li ? (rnd() - 0.5) * 0.6 : 0, st.loose ? o.looseSpread * (opts.dead ? 0.4 : 1) : 0, shade, st.loose ? o.looseBoost[li] ?? 1 : 1)
      }
    })
    // ---- a tail (tied) or a braid from the gather point down the back
    if (st.tail) {
      const g0 = add(e, mul(o.gather as V3, s))
      const tsegs = Math.min(tt.maxSegs * 2, Math.max(4, Math.round((st.tail / 0.1) * tt.segPer10cm)))
      const axis: V3[] = []
      let cur = surf.keepOut(g0, 0.012 * s).p, dir: V3 = norm([0, -0.6, -0.8])
      for (let k = 0; k <= tsegs; k++) {
        axis.push(cur)
        dir = norm(add(mul(dir, 0.6), [0, -1, -0.15]))
        cur = surf.keepOut(add(cur, mul(dir, (st.tail * s) / tsegs)), 0.012 * s).p
      }
      const side: V3 = [1, 0, 0]
      if (st.braid) {
        for (let j = 0; j < 3; j++) {
          const path = braidPath(axis, side, 0.011 * s, 0.045 * s, j)
          const tan = path.map((_q, k) => norm(sub(path[Math.min(path.length - 1, k + 1)], path[Math.max(0, k - 1)])))
          const nn = path.map((q, k) => { const d = sub(q, axis[k]); return len(d) > 1e-6 ? norm(d) : norm(cross(tan[k], side)) })
          for (const tw of [0, Math.PI / 2]) card(b, { p: path, n: nn, t: tan }, 0.016 * s, 0.02, 0.48, wHead, tw)
        }
      } else {
        for (let j = 0; j < 6; j++) {
          const ang = (j / 6) * Math.PI
          const off: V3 = [Math.cos(ang) * 0.004 * s, 0, Math.sin(ang) * 0.004 * s]
          const path = axis.map((q) => add(q, off))
          const tan = path.map((_q, k) => norm(sub(path[Math.min(path.length - 1, k + 1)], path[Math.max(0, k - 1)])))
          const nn = path.map((): V3 => [0, 0, -1])
          card(b, { p: path, n: nn, t: tan }, 0.042 * s, j % 2 ? 0.52 : 0.02, j % 2 ? 0.98 : 0.48, wHead, ang)
        }
      }
    }
  }
  const skinned = (bb: Build, mat: THREE.Material, name: string): THREE.SkinnedMesh => {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(bb.p, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(bb.n, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(bb.uv, 2))
    geo.setAttribute('hairT', new THREE.Float32BufferAttribute(bb.t, 3))
    geo.setAttribute('hairA', new THREE.Float32BufferAttribute(bb.a, 1))
    geo.setAttribute('hairS', new THREE.Float32BufferAttribute(bb.s, 1))
    const n = bb.p.length / 3, sI: number[] = [], sW: number[] = []
    for (let k = 0; k < n; k++) {
      const w = bb.w[k]
      if (w >= 0.999 || chestI < 0) { sI.push(headI, 0, 0, 0); sW.push(1, 0, 0, 0) } else { sI.push(headI, chestI, 0, 0); sW.push(w, 1 - w, 0, 0) }
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sI, 4))
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sW, 4))
    geo.setIndex(bb.i)
    geo.computeBoundingSphere()
    const mesh = new THREE.SkinnedMesh(geo, mat)
    mesh.name = fm.name + name
    mesh.bind(skel, fm.bindMatrix)
    mesh.frustumCulled = false
    // only the hero's hair casts a shadow: each caster costs a draw per shadow cascade, and a crowd's heads are small
    mesh.castShadow = !opts.dead
    fm.add(mesh)
    t.track(geo); t.track(mat)
    return mesh
  }
  if (b.i.length) { out.hair = skinned(b, hairMaterial(color, o), '_headhair'); hairShadows(out.hair, t); out.tris += b.i.length / 3 }
  // ---- cloth: a coif (head, ears, neck; the face open) or a linen cap with a veil down the back
  if (st.cloth) {
    const cb = newBuild()
    // how covered a point is (0..1, soft over a few mm: the cloth's edge is cut where it crosses 0.5, a smooth line
    // through the triangles rather than their stair-stepped edges)
    const covered = (d: V3) => {
      const az = Math.abs(Math.atan2(d[0], d[2] + o.centreBack * s))
      if (st.cloth === 'veil') return sstep(-0.004 * s, 0.004 * s, d[1] - (hairlineAt(az, o) - 0.006) * s) * sstep(-0.06 * s, -0.05 * s, d[1])
      // coif: all of the head and neck above the collar, less an oval round the face
      const oval = Math.sqrt((d[0] / (0.066 * s)) ** 2 + ((d[1] + 0.022 * s) / (0.088 * s)) ** 2)
      const face = (1 - sstep(0.93, 1.07, oval)) * sstep(-0.08 * s, -0.06 * s, d[2])
      return (1 - face) * sstep(-0.16 * s, -0.14 * s, d[1]) * (1 - sstep(0.125 * s, 0.135 * s, Math.hypot(d[0], d[2] + o.centreBack * s)))
    }
    const map = new Map<number, number>()
    const vtx = (v: number) => {
      let k = map.get(v)
      if (k !== undefined) return k
      k = cb.p.length / 3; map.set(v, k)
      const n: V3 = [Nn.getX(v), Nn.getY(v), Nn.getZ(v)]
      const p: V3 = add([PP[v * 3], PP[v * 3 + 1], PP[v * 3 + 2]], mul(n, o.clothLift * s))
      const az = Math.atan2(p[0] - e[0], p[2] - e[2] + o.centreBack * s)
      cb.p.push(...p); cb.n.push(...n); cb.t.push(0, 1, 0)
      cb.uv.push(az * 0.1 / 0.004, (p[1] - e[1]) / 0.004 * 0.1); cb.a.push(covered(sub([PP[v * 3], PP[v * 3 + 1], PP[v * 3 + 2]], e))); cb.s.push(1); cb.w.push(wHead(p))
      return k
    }
    const cloth = [fm, ...skins.filter((m) => m !== fm)]
    // the face mesh and (for the coif's neck) the body skin: index into one vertex space each
    for (const m of cloth) {
      const mp = m.geometry.getAttribute('position'), mn = m.geometry.getAttribute('normal'), mi = m.geometry.index
      if (!mi) continue
      const local = new Map<number, number>()
      const vt = (v: number) => {
        if (m === fm) return vtx(v)
        let k = local.get(v)
        if (k !== undefined) return k
        k = cb.p.length / 3; local.set(v, k)
        const n: V3 = [mn.getX(v), mn.getY(v), mn.getZ(v)]
        const p: V3 = add([mp.getX(v), mp.getY(v), mp.getZ(v)], mul(n, o.clothLift * s * 1.2))
        const az = Math.atan2(p[0] - e[0], p[2] - e[2] + o.centreBack * s)
        cb.p.push(...p); cb.n.push(...n); cb.t.push(0, 1, 0)
        cb.uv.push(az * 0.1 / 0.004, (p[1] - e[1]) / 0.004 * 0.1); cb.a.push(covered([mp.getX(v) - e[0], mp.getY(v) - e[1], mp.getZ(v) - e[2]])); cb.s.push(1); cb.w.push(wHead(p))
        return k
      }
      const mix = mi.array
      for (let t3 = 0; t3 < mix.length; t3 += 3) {
        const vs = [mix[t3], mix[t3 + 1], mix[t3 + 2]]
        if (!vs.some((v) => covered([mp.getX(v) - e[0], mp.getY(v) - e[1], mp.getZ(v) - e[2]]) > 0.02)) continue
        // the body's own head sits under the face mesh: only its neck below the face mesh's reach
        if (m !== fm && face && vs.some((v) => mp.getY(v) > e[1] - 0.09 * s)) continue
        cb.i.push(vt(vs[0]), vt(vs[1]), vt(vs[2]))
      }
    }
    if (st.cloth === 'veil') {
      // a sheet from an arc over the crown: columns that follow the head back, then fall behind the shoulders
      const cols = o.veilCols[tier] ?? 16, vsegs = Math.max(8, Math.round(tt.segPer10cm * 2.4))
      const base = cb.p.length / 3
      for (let c = 0; c <= cols; c++) {
        const a = -Math.PI * 0.62 + (c / cols) * Math.PI * 1.24
        const start: V3 = add(e, mul([Math.sin(a) * 0.085, 0.07 + Math.cos(a) * 0.035, -0.045 - (1 - Math.cos(a)) * 0.02], s))
        let cur = surf.keepOut(start, 0.006 * s).p, dir: V3 = norm([Math.sin(a) * 0.4, 0.15, -1])
        for (let k = 0; k <= vsegs; k++) {
          const h = surf.nearest(cur)
          const n: V3 = h ? h.n : [0, 0, -1]
          cb.p.push(...cur); cb.n.push(...n); cb.t.push(...dir)
          cb.uv.push(c / cols * 6, k / vsegs * 9); cb.a.push(1); cb.s.push(1); cb.w.push(wHead(cur))
          const onHead = !!h && h.d < 0.03 * s && h.q[1] > e[1] - 0.06 * s
          const want: V3 = onHead ? norm(sub(add(dir, [0, -0.5, 0]), mul(n, dot(add(dir, [0, -0.5, 0]), n)))) : norm([Math.sin(a) * 0.25, -1, -0.1])
          dir = norm(add(mul(dir, 0.5), mul(want, 0.5)))
          cur = surf.keepOut(add(cur, mul(dir, (o.veilLen * s) / vsegs)), 0.006 * s).p
        }
      }
      for (let c = 0; c < cols; c++) for (let k = 0; k < vsegs; k++) {
        const a0 = base + c * (vsegs + 1) + k, a1 = a0 + vsegs + 1
        cb.i.push(a0, a1, a0 + 1, a1, a1 + 1, a0 + 1)
      }
    }
    const linen = new THREE.Color(opts.dead ? o.linenDead : o.linen)
    if (cb.i.length) { out.cloth = skinned(cb, clothMaterial(linen), '_headcloth'); out.tris += cb.i.length / 3 }
  }
  fm.userData.bfHeadHairInfo = { style, tris: out.tris }
  return out
}
