// Beards and stubble (Step 40). The forge paints a beard shadow into the skin (recipe blight.stubble). Here:
//   stubble also gets a short-hair bump (a finer, sharper bump than pores, and rougher) through the skin shader's
//   micro detail (skin.ts BF_SKIN_STUBBLE, a per-vertex `skinStubble` weight over the beard area);
//   beards (short, full, a moustache) are cards grown over the jaw, chin, cheeks and upper lip, each weighted like
//   the skin it grows from, so they open with the jaw (mouth.ts) and turn with the head. Full beards hang past
//   the chin. Same material as head hair (hair.ts): strand highlights, wet in rain, dirt and matting on the dead.
// Pure maths (the beard area, strand growth) is node-tested (beard.test.ts).
import * as THREE from 'three'
import type { TierName } from './tiers.ts'
import type { Tracker } from './memory.ts'
import { scatter } from './finehair.ts'
import { HEAD_HAIR, Surface, hairMaterial, hairShadows, card, newBuild, hrng, type Build } from './hair.ts'

export type BeardStyle = 'none' | 'short' | 'full' | 'moustache'

// ---- tuning ----
export const BEARD = {
  /** Who: stubble (the recipe's blight.stubble: beard.test.ts checks), the beard, and its colour if not the hair's. */
  cast: {
    player_man: { stubble: 0.7, beard: 'none' }, survivor_carpenter: { stubble: 0.5, beard: 'moustache' },
    survivor_elder: { stubble: 0.5, beard: 'full', color: '#e2ded6' }, survivor_smith: { stubble: 0.8, beard: 'full' },
    watch_archer_1: { stubble: 0.3, beard: 'none' }, watch_crossbow_1: { stubble: 0.9, beard: 'short' },
    watch_crossbow_2: { stubble: 0.5, beard: 'none' }, watch_spear_1: { stubble: 0.4, beard: 'short' },
    watch_spear_3: { stubble: 0.1, beard: 'none' },
    dead_bloater: { stubble: 0, beard: 'full' }, dead_shambler_broad: { stubble: 0, beard: 'short' },
    stand_villager: { stubble: 0.7, beard: 'none' }, stand_dead_heavy: { stubble: 0.6, beard: 'full' }, stand_dead_runner: { stubble: 0.5, beard: 'short' },
  } as Record<string, { stubble: number; beard: BeardStyle; color?: string }>,
  /** The beard area, from the eye midpoint (m, scaled): top of the cheeks, the jaw's reach back, how far down the
   *  throat; the lips kept clear (half-width, half-height round the slit). */
  cheekTop: -0.042, back: -0.105, throat: -0.165, lipHalf: 0.026, lipHalfH: 0.006,
  /** Strand length (m, scaled) on the face, past the chin (full), and cards per layer per tier. */
  styles: {
    short: { len: 0.014, loose: 0, area: 'beard' },
    full: { len: 0.035, loose: 0.04, area: 'beard' },
    moustache: { len: 0.016, loose: 0, area: 'lip' },
  } as Record<Exclude<BeardStyle, 'none'>, { len: number; loose: number; area: 'beard' | 'lip' }>,
  tiers: {
    medium: { cards: [90, 60, 0], segs: 3, widthMul: 1.4 },
    high: { cards: [160, 130, 90], segs: 4, widthMul: 1 },
    ultra: { cards: [220, 180, 140], segs: 6, widthMul: 0.85 },
  } as Partial<Record<TierName, { cards: number[]; segs: number; widthMul: number }>>,
  /** Layers: lift off the skin and card width (m, scaled). */
  layers: [{ lift: 0.0015, width: 0.011 }, { lift: 0.004, width: 0.008 }, { lift: 0.0065, width: 0.006 }],
  moustacheShare: 0.3,
  /** Card width multiplier: beard locks are fine, and wide short cards show their rectangles. */
  cardNarrow: 0.6,
  /** Alpha multiplier per layer: beard hair is coarse and packed; at the strands' own alpha it reads as wisps. */
  boost: [1.4, 1.25, 1.1],
  /** How much the skin under each beard takes the beard's colour (skin.ts BF_SKIN_BEARD): the packed roots. */
  rootCover: { short: 0.8, full: 0.95, moustache: 0.85 } as Record<string, number>,
}
// ----------------

type V3 = [number, number, number]
const sstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

/** Where beard grows (0..1), from a point's offset to the eye midpoint (m), the slit's height below the eyes (a
 *  negative number, m) and the scale. `lip` = the moustache's strip over the upper lip only. */
export function beardMask(d: V3, slitDy: number, s: number, area: 'beard' | 'lip' = 'beard', o = BEARD): number {
  const [x, y, z] = d, ax = Math.abs(x)
  if (area === 'lip') {
    // the upper lip between the slit and the nose, out to the mouth's corners
    return sstep(slitDy + 0.002 * s, slitDy + 0.005 * s, y) * (1 - sstep(slitDy + 0.014 * s, slitDy + 0.018 * s, y)) * (1 - sstep(0.026 * s, 0.032 * s, ax)) * sstep(-0.03 * s, -0.015 * s, z)
  }
  // the cheeks' top slopes down from under the eye to the ear; the jaw's back edge; down the throat
  const top = (o.cheekTop - 0.25 * Math.max(0, ax - 0.035 * s) / s) * s
  let m = 1 - sstep(top - 0.006 * s, top + 0.006 * s, y)
  m *= sstep(o.throat * s, o.throat * s + 0.02 * s, y)
  m *= sstep(o.back * s, o.back * s + 0.012 * s, z)
  // not the nose and the cheekbones' front (above the mouth, off the lip strip) unless it's the moustache's place
  const aboveLip = sstep(slitDy + 0.018 * s, slitDy + 0.024 * s, y) * (1 - sstep(0.035 * s, 0.045 * s, ax))
  m *= 1 - aboveLip
  // the lips themselves stay clear
  const lips = (1 - sstep(o.lipHalf * s * 0.8, o.lipHalf * s, ax)) * (1 - sstep(o.lipHalfH * s, o.lipHalfH * s * 1.8, Math.abs(y - slitDy)))
  m *= 1 - lips
  // and the front of the throat thins (an even shadow, not a pelt)
  if (y < slitDy - 0.07 * s && z > -0.06 * s) m *= 0.6
  return Math.max(0, Math.min(1, m))
}

/** One beard strand: down the face (and forward at the chin), kept `lift` off it; a full beard's free length
 *  falls below the chin. */
export function growBeard(root: V3, rootN: V3, e: V3, s: number, surf: Surface, lift: number, len: number, loose: number, segs: number, rnd: () => number, moustache = false): { p: V3[]; n: V3[]; t: V3[] } {
  const p: V3[] = [add(root, mul(rootN, lift))], n: V3[] = [rootN], t: V3[] = []
  const total = len + loose, step = total / segs
  const side = root[0] >= e[0] ? 1 : -1
  let dir: V3 = moustache ? norm([side * 0.8, -0.6, 0.2]) : norm([0, -1, 0.35])
  const jit: V3 = [(rnd() - 0.5) * 0.4, 0, (rnd() - 0.5) * 0.3]
  let along = 0
  for (let k = 0; k < segs; k++) {
    const cur = p[k], h = surf.nearest(cur)
    let want: V3 = moustache ? norm(add([side * 0.8, -0.7, 0.1], jit)) : norm(add([0, -1, 0.3], jit))
    const free = along >= len || !h || h.d > 0.02 * s
    if (!free && h) want = norm(sub(want, mul(h.n, dot(want, h.n))))
    else want = norm(add(want, [0, -0.8, 0.15]))
    dir = norm(add(mul(dir, 0.5), mul(want, 0.5)))
    const k2 = surf.keepOut(add(cur, mul(dir, step)), lift)
    t.push(norm(sub(k2.p, cur)))
    p.push(k2.p); n.push(k2.n ?? n[k])
    along += step
  }
  t.push(t[t.length - 1])
  return { p, n, t }
}

export interface Beard { style: BeardStyle; mesh: THREE.SkinnedMesh | null; stubble: number; tris: number }

/** Stubble bump and beard cards for a character (after applySkin and applyMouth; Medium and up). */
export function applyBeard(root: THREE.Object3D, id: string, tier: TierName, t: Tracker, opts: { dead?: boolean; seed?: number } = {}, o = BEARD): Beard | null {
  const who = o.cast[id]
  if (!who) return null
  let face: THREE.SkinnedMesh | null = null, eyes: THREE.Mesh | null = null
  const skins: THREE.SkinnedMesh[] = [], clothes: THREE.SkinnedMesh[] = []
  root.traverse((x) => {
    const m = x as THREE.SkinnedMesh
    if (!m.isMesh || /_(lod|far)$/.test(m.name)) return
    const name = (m.material as THREE.Material).name
    if (name === 'mh_skin_face') face = m
    else if (name === 'mh_skin' && m.isSkinnedMesh) skins.push(m)
    else if (/eyes_ball|fire_eyes/.test(name) && !eyes) eyes = m
    else if (name === 'mh_outfit' && m.isSkinnedMesh) clothes.push(m)
  })
  const fm = (face ?? skins[0] ?? null) as THREE.SkinnedMesh | null
  if (!fm || !eyes || fm.userData.bfBeard) return null
  fm.userData.bfBeard = true
  const eg = (eyes as THREE.Mesh).geometry
  eg.computeBoundingBox()
  const eb = eg.boundingBox!
  const e: V3 = [(eb.min.x + eb.max.x) / 2, (eb.min.y + eb.max.y) / 2, (eb.min.z + eb.max.z) / 2]
  const s = ((eb.max.x - eb.min.x) - (eb.max.y - eb.min.y)) / 0.063
  const slitDy = ((fm.userData.bfMouthAt?.slit as number | undefined) ?? e[1] - 0.068 * s) - e[1]
  const out: Beard = { style: who.beard, mesh: null, stubble: who.stubble, tris: 0 }
  // ---- stubble: a per-vertex weight on the face skin, read by the skin shader's micro detail
  if (who.stubble > 0) for (const m of face ? [fm] : skins) {
    const mat = m.material as THREE.MeshStandardMaterial
    if (!mat.defines || !('BF_SKIN_DETAIL' in mat.defines)) continue
    const P = m.geometry.getAttribute('position')
    const w = new Float32Array(P.count)
    for (let i = 0; i < P.count; i++) w[i] = who.stubble * beardMask([P.getX(i) - e[0], P.getY(i) - e[1], P.getZ(i) - e[2]], slitDy, s)
    m.geometry.setAttribute('skinStubble', new THREE.BufferAttribute(w, 1))
    mat.defines = { ...mat.defines, BF_SKIN_STUBBLE: '' }
    mat.needsUpdate = true
  }
  const tt = o.tiers[tier]
  if (who.beard === 'none' || !tt) return out
  const st = o.styles[who.beard]
  const hex = who.color ?? HEAD_HAIR.cast[id]?.[1] ?? '#2a1e16'
  const color = new THREE.Color(hex)
  if (opts.dead) color.lerp(new THREE.Color(0x6a665e), 1 - HEAD_HAIR.deadDull).multiplyScalar(0.85)
  // ---- the packed roots: the skin under the beard takes its colour (every tier, so far LODs keep the beard)
  for (const m of face ? [fm] : skins) {
    const mat = m.material as THREE.MeshStandardMaterial
    if (!mat.defines || !('BF_SKIN_DETAIL' in mat.defines)) continue
    const P = m.geometry.getAttribute('position')
    const w = new Float32Array(P.count * 4)
    for (let i = 0; i < P.count; i++) {
      w[i * 4] = color.r; w[i * 4 + 1] = color.g; w[i * 4 + 2] = color.b
      w[i * 4 + 3] = (o.rootCover[who.beard] ?? 0.8) * beardMask([P.getX(i) - e[0], P.getY(i) - e[1], P.getZ(i) - e[2]], slitDy, s, st.area)
    }
    m.geometry.setAttribute('skinBeard', new THREE.BufferAttribute(w, 4))
    mat.defines = { ...mat.defines, BF_SKIN_BEARD: '' }
    mat.needsUpdate = true
  }
  // ---- the surface the beard keeps off: face, neck, chest and the clothes there (bind pose)
  const pts: number[] = [], nrm: number[] = []
  for (const m of [fm, ...skins.filter((x) => x !== fm), ...clothes]) {
    const P = m.geometry.getAttribute('position'), N = m.geometry.getAttribute('normal')
    if (!P || !N) continue
    for (let i = 0; i < P.count; i++) {
      const y = P.getY(i)
      if (y < e[1] - 0.35 * s || y > e[1] + 0.02 * s || Math.abs(P.getX(i) - e[0]) > 0.2 * s) continue
      pts.push(P.getX(i), y, P.getZ(i)); nrm.push(N.getX(i), N.getY(i), N.getZ(i))
    }
  }
  const surf = new Surface(new Float32Array(pts), new Float32Array(nrm), 0.01 * s)
  const P = fm.geometry.getAttribute('position'), Nn = fm.geometry.getAttribute('normal'), I = fm.geometry.index
  const si = fm.geometry.getAttribute('skinIndex'), sw = fm.geometry.getAttribute('skinWeight')
  if (!I) return out
  const PP = new Float32Array(P.count * 3)
  for (let i = 0; i < P.count; i++) { PP[i * 3] = P.getX(i); PP[i * 3 + 1] = P.getY(i); PP[i * 3 + 2] = P.getZ(i) }
  const mask = new Float32Array(P.count)
  for (let i = 0; i < P.count; i++) mask[i] = beardMask([PP[i * 3] - e[0], PP[i * 3 + 1] - e[1], PP[i * 3 + 2] - e[2]], slitDy, s, st.area)
  const ix = I.array, rnd = hrng((opts.seed ?? 1) * 7 + 3)
  const b: Build = newBuild()
  const weights: { i: number[]; w: number[] }[] = [] // per card: the root vertex's skinning
  const share = who.beard === 'moustache' ? o.moustacheShare : 1
  o.layers.forEach((L, li) => {
    const count = Math.round((tt.cards[li] ?? 0) * share)
    if (!count) return
    const roots = scatter(PP, ix, (t3) => Math.min(mask[ix[t3 * 3]], mask[ix[t3 * 3 + 1]], mask[ix[t3 * 3 + 2]]) > 0.6 ? 1 : 0, count, (opts.seed ?? 1) * 13 + li)
    for (const r0 of roots) {
      const v3 = [ix[r0.tri * 3], ix[r0.tri * 3 + 1], ix[r0.tri * 3 + 2]]
      const at = (k: number) => PP[v3[0] * 3 + k] * r0.b[0] + PP[v3[1] * 3 + k] * r0.b[1] + PP[v3[2] * 3 + k] * r0.b[2]
      const root: V3 = [at(0), at(1), at(2)]
      const rn = norm([Nn.getX(v3[0]) + Nn.getX(v3[1]) + Nn.getX(v3[2]), Nn.getY(v3[0]) + Nn.getY(v3[1]) + Nn.getY(v3[2]), Nn.getZ(v3[0]) + Nn.getZ(v3[1]) + Nn.getZ(v3[2])])
      // the free part only for roots low on the face (the chin and jaw line), so the cheeks stay short
      const low = sstep(slitDy - 0.03 * s, slitDy - 0.06 * s, root[1] - e[1])
      const strand = growBeard(root, rn, e, s, surf, L.lift * s, st.len * s * (0.75 + rnd() * 0.5), st.loose * s * low * (0.6 + rnd() * 0.6), tt.segs + (st.loose ? 2 : 0), rnd, who.beard === 'moustache')
      const before = b.p.length / 3
      const shade = opts.dead ? HEAD_HAIR.dirt[0] + rnd() * (HEAD_HAIR.dirt[1] - HEAD_HAIR.dirt[0]) : 0.9 + rnd() * 0.2
      card(b, strand, L.width * o.cardNarrow * s * tt.widthMul * (0.8 + rnd() * 0.4) * (opts.dead ? HEAD_HAIR.mattedWidth : 1), li ? 0.52 : 0.02, li ? 0.98 : 0.48, () => 1, li ? (rnd() - 0.5) * 0.5 : 0, 0, shade, o.boost[li] ?? 1)
      const dom = r0.b[0] >= r0.b[1] && r0.b[0] >= r0.b[2] ? v3[0] : r0.b[1] >= r0.b[2] ? v3[1] : v3[2]
      const wi = [0, 1, 2, 3].map((k) => si.getComponent(dom, k)), ww = [0, 1, 2, 3].map((k) => sw.getComponent(dom, k))
      for (let k = before; k < b.p.length / 3; k++) weights.push({ i: wi, w: ww })
    }
  })
  if (!b.i.length) return out
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2))
  geo.setAttribute('hairT', new THREE.Float32BufferAttribute(b.t, 3))
  geo.setAttribute('hairA', new THREE.Float32BufferAttribute(b.a, 1))
  geo.setAttribute('hairS', new THREE.Float32BufferAttribute(b.s, 1))
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(weights.flatMap((x) => x.i), 4))
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights.flatMap((x) => x.w), 4))
  geo.setIndex(b.i)
  geo.computeBoundingSphere()
  const mat = hairMaterial(color)
  mat.name = 'bf_beard'
  const mesh = new THREE.SkinnedMesh(geo, mat)
  mesh.name = fm.name + '_beard'
  mesh.bind(fm.skeleton, fm.bindMatrix)
  mesh.frustumCulled = false
  mesh.castShadow = !opts.dead
  hairShadows(mesh, t)
  fm.add(mesh)
  t.track(geo); t.track(mat)
  out.mesh = mesh
  out.tris = b.i.length / 3
  fm.userData.bfBeardInfo = { style: who.beard, stubble: who.stubble, tris: out.tris }
  return out
}
