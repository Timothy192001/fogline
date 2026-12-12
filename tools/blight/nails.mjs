// Blighthold fingernails, part 1 (Step 32): a thin, raised, curved nail plate on each fingertip of a forged
// MakeHuman model, as its own skinned primitive (material mh_nails, Step 33 shades it), on the full model only.
// The plate follows the skin of the last finger segment, sits a little proud of it, tucks under the cuticle and the
// side folds, and its free edge overhangs the fingertip. Each plate: a NAIL.cols x NAIL.rows grid (~60 triangles).
// The nail texture (lengthwise ridges, half-moon, white free edge with chips) is painted here; per-nail tint
// (a blackened nail, dirt) rides in vertex colours. The dead get dull, split, grey-yellow plates, and some torn off.
// Step 33 (material): a roughness map (soft keratin shine on the plate, rougher free edge and cuticle line, matte
// dirt), clear plate over the painted bed (alpha), opaque free edge; the dead's nails look longer (the beds shrink
// back), cracked, with dried blood and soil packed into the folds.
//   node tools/blight/nails.mjs in.glb out.glb [recipe.json]   (recipe: defaults to $FORGE_RECIPE)
import fs from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import sharp from 'sharp'

// ---- tuning ----
export const NAIL = {
  cols: 6, rows: 7,          // grid points across and along (5 x 6 quads = 60 triangles a nail, ~300 a hand)
  start: 0.43,               // where the nail starts, as a share of the last segment (0 = last joint, 1 = tip)
  end: 0.97,                 // where the plate leaves the skin (the free edge overhangs past this)
  overhang: 0.0008,          // m past the fingertip
  deadOverhang: 0.0026,      // the dead: the skin shrinks back from the nail, so it stands out longer
  rough: { plate: 0.28, edge: 0.5, cuticle: 0.62, dirt: 0.9, dead: 0.72, blood: 0.45 },
  width: 0.6,               // share of the finger's half-width the plate covers
  thumbWidth: 0.66,
  proud: 0.00045,            // m the plate's middle stands above the skin
  sideSink: 0.0006,          // m the side edges tuck into the folds
  baseSink: 0.0004,          // m the base tucks under the cuticle
  curve: 0.00035,            // extra arch across the plate (m)
  search: 0.0022,            // m: skin points this close (across the finger) give the height under a grid point
  tex: 256,                  // nail texture size
  torn: 0.4,                 // the dead: share of nails torn off
  seed: 32,
}
// ----------------

const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky']
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const [inp, out, recipeArg] = process.argv.slice(2)
if (!inp || !out) { console.log('usage: nails.mjs in.glb out.glb [recipe.json]'); process.exit(1) }
const recipe = JSON.parse(fs.readFileSync(recipeArg || process.env.FORGE_RECIPE, 'utf8'))
const bl = recipe.blight ?? {}
const dead = bl.kind === 'dead'
let rs = ((bl.seed ?? 1) * 7919 + NAIL.seed) >>> 0
const rnd = () => ((rs = (rs * 1664525 + 1013904223) >>> 0) / 4294967296)

const doc = await io.read(inp)
const root = doc.getRoot()
const skinMat = root.listMaterials().find((m) => m.getName() === 'mh_skin')
if (!skinMat) throw new Error('no mh_skin material')
const mesh = root.listMeshes().find((m) => m.listPrimitives().some((p) => p.getMaterial() === skinMat))
const prim = mesh.listPrimitives().find((p) => p.getMaterial() === skinMat)
const node = root.listNodes().find((n) => n.getMesh() === mesh)
const joints = node.getSkin().listJoints().map((j) => j.getName())
const jix = new Map(joints.map((n, i) => [n, i]))

const deq = (a) => { const r = a.getArray(); if (!a.getNormalized()) return r; const m = r instanceof Uint8Array ? 255 : r instanceof Uint16Array ? 65535 : r instanceof Int16Array ? 32767 : r instanceof Int8Array ? 127 : 1; return Float32Array.from(r, (x) => Math.max(-1, x / m)) }
const P = deq(prim.getAttribute('POSITION')), N = deq(prim.getAttribute('NORMAL'))
const J = prim.getAttribute('JOINTS_0').getArray(), W = deq(prim.getAttribute('WEIGHTS_0'))
const nv = P.length / 3
const wOf = (name) => { const out = new Float32Array(nv), j = jix.get(name); if (j === undefined) return out; for (let v = 0; v < nv; v++) for (let k = 0; k < 4; k++) if (J[v * 4 + k] === j) out[v] += W[v * 4 + k]; return out }
const V3 = (x = 0, y = 0, z = 0) => [x, y, z]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a) => mul(a, 1 / (Math.hypot(...a) || 1))
const pt = (v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], nm = (v) => [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]]
const centre = (w) => { let s = 0, c = V3(); for (let v = 0; v < nv; v++) if (w[v] > 0) { s += w[v]; c = add(c, mul(pt(v), w[v])) } return mul(c, 1 / (s || 1)) }
const prod = (a, b, k = 4) => a.map((x, i) => k * x * b[i])

const plates = []   // { side, finger, bone, verts: [[x,y,z]...], uv, black }
for (const side of ['l', 'r']) {
  const wh = wOf('hand_' + side), wl = wOf('lowerarm_' + side)
  const seg = Object.fromEntries(FINGERS.map((f) => [f, [1, 2, 3].map((k) => wOf(`${f}_0${k}_${side}`)).concat([wOf(`${f}_04_leaf_${side}`)])]))
  const cWrist = centre(prod(wh, wl))
  const kn = Object.fromEntries(FINGERS.map((f) => [f, centre(prod(wh, seg[f][0]))]))
  const cMcp = mul(add(add(kn.index, kn.middle), add(kn.ring, kn.pinky)), 0.25)
  const tipC = (f) => centre(seg[f][3].map((x, i) => x + 0.3 * seg[f][2][i]))
  const along = unit(sub(cMcp, cWrist)), thumbv = unit(sub(tipC('thumb'), cWrist))
  let dn = side === 'l' ? cross(thumbv, along) : cross(along, thumbv)
  dn = unit(sub(dn, mul(along, dot(dn, along))))
  for (const f of FINGERS) {
    const [, s2, s3, s4] = seg[f]
    const dj = centre(prod(s2, s3))
    const dist = []
    for (let v = 0; v < nv; v++) if (s3[v] + s4[v] > 0.5) dist.push(v)
    if (dist.length < 8) continue
    // the finger's axis: from the last joint to the farthest point of the segment
    let ax = unit(sub(tipC(f), dj)), L = 0
    for (const v of dist) L = Math.max(L, dot(sub(pt(v), dj), ax))
    // its back: the mean normal of the segment's back-facing skin, square to the axis
    let d = V3()
    for (const v of dist) { const k = Math.max(0, dot(nm(v), dn)); d = add(d, mul(nm(v), k * k)) }
    d = unit(sub(d, mul(ax, dot(d, ax))))
    const cx = unit(cross(ax, d))
    // the segment in finger coordinates: s (0..1 along), u (m across), h (m up the back)
    const pts = dist.map((v) => { const q = sub(pt(v), dj); return { s: dot(q, ax) / L, u: dot(q, cx), h: dot(q, d), back: dot(nm(v), d) } })
    // finger centre line and half-width round the nail's middle
    const mid = pts.filter((q) => q.s > 0.55 && q.s < 0.8)
    const uMin = Math.min(...mid.map((q) => q.u)), uMax = Math.max(...mid.map((q) => q.u))
    const u0 = (uMin + uMax) / 2, half = (uMax - uMin) / 2 * (f === 'thumb' ? NAIL.thumbWidth : NAIL.width)
    const height = (s, u) => {
      let best = -Infinity
      for (const q of pts) if (q.back > 0.2 && Math.abs(q.s - s) * L < NAIL.search && Math.abs(q.u - u) < NAIL.search) best = Math.max(best, q.h)
      return best
    }
    const verts = [], uv = []
    const sEnd = NAIL.end, sOver = 1 + (dead ? NAIL.deadOverhang : NAIL.overhang) / L
    let lastRow = null, prevRow = null
    for (let j = 0; j < NAIL.rows; j++) {
      const t = j / (NAIL.rows - 1)
      const s = NAIL.start + (sOver - NAIL.start) * t
      const row = []
      for (let i = 0; i < NAIL.cols; i++) {
        const k = (i / (NAIL.cols - 1)) * 2 - 1          // -1 .. 1 across
        // the plate narrows a little toward its base and rounds off at the free edge
        const u = u0 + k * half * (0.9 + 0.1 * Math.min(1, t * 3))
        let h = s <= sEnd - 0.06 ? height(s, u) : -Infinity
        if (!isFinite(h)) h = lastRow ? lastRow[i] + (lastRow[i] - (prevRow ?? lastRow)[i]) * 0.5 : height(Math.min(s, sEnd - 0.1), u)  // past the tip: carry on, curving a little less than the skin
        if (!isFinite(h)) h = 0
        row.push(h)
        const lift = NAIL.proud + NAIL.curve * (1 - k * k) - NAIL.sideSink * k ** 4 - NAIL.baseSink * Math.max(0, 1 - t * 4)
        const p = add(add(dj, mul(ax, s * L)), add(mul(cx, u), mul(d, h + lift)))
        verts.push(p); uv.push([(k + 1) / 2, t])
      }
      // free edge rows keep their height from the last row over skin
      if (s <= sEnd - 0.06) { prevRow = lastRow; lastRow = row }
    }
    plates.push({ side, finger: f, bone: jix.get(`${f}_03_${side}`), verts, uv })
  }
}
if (!plates.length) throw new Error('no fingers found')

// which nails: the dead lose some; per-nail tint (vertex colour): a blackened nail from the recipe, dirt
const black = new Set(bl.nails?.black ?? [])
const keep = plates.filter(() => !dead || rnd() > NAIL.torn)
const nPos = [], nNrm = [], nUv = [], nCol = [], nJ = [], nW = [], nIdx = []
for (const pl of keep) {
  const base = nPos.length / 3, C = NAIL.cols
  const tint = black.has(`${pl.finger}_${pl.side}`) ? [0.32, 0.2, 0.24] : dead ? [0.8 + rnd() * 0.25, 0.78 + rnd() * 0.2, 0.7] : [1, 1, 1]
  for (let k = 0; k < pl.verts.length; k++) {
    nPos.push(...pl.verts[k]); nUv.push(...pl.uv[k]); nCol.push(...tint, 1); nJ.push(pl.bone, 0, 0, 0); nW.push(1, 0, 0, 0)
    // normal from the grid's neighbours
    const i = k % C, j = (k / C) | 0
    const a = pl.verts[j * C + Math.min(C - 1, i + 1)], b = pl.verts[j * C + Math.max(0, i - 1)]
    const c = pl.verts[Math.min(NAIL.rows - 1, j + 1) * C + i], e = pl.verts[Math.max(0, j - 1) * C + i]
    let n = unit(cross(sub(a, b), sub(c, e)))
    nNrm.push(...n)
  }
  for (let j = 0; j < NAIL.rows - 1; j++) for (let i = 0; i < C - 1; i++) {
    const a = base + j * C + i, b = a + 1, c = a + C, e = c + 1
    nIdx.push(a, b, c, b, e, c)
  }
}
// face the triangles out (along the plate's normal)
for (let t = 0; t < nIdx.length; t += 3) {
  const [a, b, c] = [nIdx[t], nIdx[t + 1], nIdx[t + 2]].map((v) => [nPos[v * 3], nPos[v * 3 + 1], nPos[v * 3 + 2]])
  const fn = cross(sub(b, a), sub(c, a)), vn = [nNrm[nIdx[t] * 3], nNrm[nIdx[t] * 3 + 1], nNrm[nIdx[t] * 3 + 2]]
  if (dot(fn, vn) < 0) { const x = nIdx[t + 1]; nIdx[t + 1] = nIdx[t + 2]; nIdx[t + 2] = x }
}

// ---- nail texture: lengthwise ridges, half-moon at the base, white free edge with small chips ----
async function nailTexture() {
  const S = NAIL.tex, px = Buffer.alloc(S * S * 4), rg = Buffer.alloc(S * S * 4)
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
  const chips = Array.from({ length: 9 }, () => [rnd(), 0.02 + rnd() * 0.05])
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / (S - 1), v = y / (S - 1), k = u * 2 - 1
    const ridge = 0.5 + 0.5 * Math.sin(u * 70 + Math.sin(v * 5 + u * 13) * 0.8)
    const freeEdge = 0.87 - 0.04 * k * k + chips.reduce((m, [cu, cd]) => Math.max(m, cd * Math.max(0, 1 - Math.abs(u - cu) * 30)), 0)
    let r, g, b, a = 255, rough = NAIL.rough.plate
    const grain = rnd()
    // the nail's outline: rounded base corners, a curved free edge; outside it the plate is not there (alpha 0)
    const ax = Math.abs(k), baseR = 0.35
    const corner = v < baseR ? Math.hypot(Math.max(0, ax - (1 - baseR)) / baseR, (baseR - v) / baseR) : Math.max(0, ax - (1 - baseR)) / baseR
    const tipEdge = 0.97 - 0.12 * k * k
    const inside = (1 - smooth(0.92, 1.0, Math.max(corner, ax))) * (1 - smooth(tipEdge - 0.02, tipEdge, v))
    if (!dead) {
      // the plate over pink nail bed, paler at the half-moon, white past the free edge
      r = 228; g = 200; b = 194
      const lun = (1 - smooth(0.12, 0.2, v + 0.08 * k * k)) * (1 - smooth(0.55, 0.85, Math.abs(k)))
      r += lun * 12; g += lun * 20; b += lun * 22
      const fe = smooth(freeEdge, freeEdge + 0.03, v)
      r = r * (1 - fe) + 236 * fe; g = g * (1 - fe) + 226 * fe; b = b * (1 - fe) + 204 * fe
      const rr = 0.86 + 0.14 * ridge; r *= rr; g *= rr; b *= rr
      // the base edge, under the cuticle: a touch darker
      const cut = 1 - smooth(0, 0.08, v); r *= 1 - 0.2 * cut; g *= 1 - 0.25 * cut; b *= 1 - 0.25 * cut
      // the plate is clear keratin: the painted nail bed shows through; the free edge is opaque
      a = Math.round(255 * inside * (0.3 + 0.12 * lun + 0.58 * fe))
      // dirt caught on the underside of the free edge: matte, dark
      const dirt = fe * smooth(0.3, 0.9, grain) * smooth(freeEdge + 0.02, freeEdge + 0.08, v)
      r = r * (1 - dirt * 0.5); g = g * (1 - dirt * 0.55); b = b * (1 - dirt * 0.6)
      rough = NAIL.rough.plate * (1 - fe) + NAIL.rough.edge * fe
      rough = rough * (1 - cut) + NAIL.rough.cuticle * cut
      rough = rough * (1 - dirt) + NAIL.rough.dirt * dirt + (ridge - 0.5) * 0.04
    } else {
      // dead: thick, dull grey-yellow, ridged and split
      r = 150; g = 138; b = 104
      const rr = 0.75 + 0.35 * ridge; r *= rr; g *= rr; b *= rr
      const split = Math.abs(Math.sin(u * 19 + v * 2)) < 0.05 && v > 0.4
      if (split) { r = 40; g = 30; b = 24 }
      const fe = smooth(freeEdge - 0.05, freeEdge, v)
      r = r * (1 - fe) + 70 * fe; g = g * (1 - fe) + 56 * fe; b = b * (1 - fe) + 40 * fe   // broken, dirty edge
      a = Math.round(255 * inside * 0.92)
      rough = NAIL.rough.dead + (ridge - 0.5) * 0.1 + (split ? 0.15 : 0)
      // dried blood in the fold at the base and soil packed along the sides and under the edge
      const fold = (1 - smooth(0.0, 0.14, v)) + smooth(0.75, 0.95, ax) * 0.7
      const blood = fold * smooth(0.25, 0.7, grain * 0.6 + 0.4 * Math.sin(u * 31 + v * 7) ** 2)
      r = r * (1 - blood) + 74 * blood; g = g * (1 - blood) + 22 * blood; b = b * (1 - blood) + 18 * blood
      const soil = Math.max(fe, fold * 0.5) * smooth(0.4, 0.8, grain)
      r = r * (1 - soil) + 46 * soil; g = g * (1 - soil) + 36 * soil; b = b * (1 - soil) + 26 * soil
      rough = rough * (1 - blood) + NAIL.rough.blood * blood
      rough = rough * (1 - soil) + NAIL.rough.dirt * soil
    }
    const o = (y * S + x) * 4
    px[o] = Math.min(255, r); px[o + 1] = Math.min(255, g); px[o + 2] = Math.min(255, b); px[o + 3] = a
    // glTF metallic-roughness: G = roughness, B = metalness (0)
    rg[o] = 255; rg[o + 1] = Math.round(Math.min(1, Math.max(0.04, rough)) * 255); rg[o + 2] = 0; rg[o + 3] = 255
  }
  const col = await sharp(px, { raw: { width: S, height: S, channels: 4 } }).png().toBuffer()
  const mr = await sharp(rg, { raw: { width: S, height: S, channels: 4 } }).resize(S / 2, S / 2).removeAlpha().png().toBuffer()
  return { col, mr }
}

const buf = root.listBuffers()[0]
const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf)
const maps = await nailTexture()
const tex = doc.createTexture('mh_nails').setMimeType('image/png').setImage(maps.col)
const mrTex = doc.createTexture('mh_nails_mr').setMimeType('image/png').setImage(maps.mr)
const mat = doc.createMaterial('mh_nails').setBaseColorTexture(tex).setMetallicRoughnessTexture(mrTex).setRoughnessFactor(1).setMetallicFactor(0)
  .setDoubleSided(true).setAlphaMode('BLEND')
const np = doc.createPrimitive()
  .setAttribute('POSITION', acc('VEC3', new Float32Array(nPos)))
  .setAttribute('NORMAL', acc('VEC3', new Float32Array(nNrm)))
  .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(nUv)))
  .setAttribute('COLOR_0', acc('VEC4', new Float32Array(nCol)))
  .setAttribute('JOINTS_0', acc('VEC4', new Uint16Array(nJ)))
  .setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array(nW)))
  .setIndices(acc('SCALAR', new Uint32Array(nIdx)))
  .setMaterial(mat)
mesh.addPrimitive(np)
await io.write(out, doc)
console.log(`  nails: ${keep.length} plates, ${nIdx.length / 3} triangles${dead ? ` (${plates.length - keep.length} torn off)` : ''}`)
