// Blighthold: the player's Ultra hero skin set (Step 29). Splits the forge body's skin (material mh_skin) into three
// materials so only the face and hands get big textures:
//   mh_skin        the body, keeps the 2048 skin maps
//   mh_skin_face   the head (triangles skinned mostly to Head): its region of the skin maps, upscaled to HERO.size
//   mh_skin_hands  both hands (hand and finger bones): left hand in the left half, right hand in the right half
// The upscaled regions gain pores and fine creases (colour and normal), so the extra pixels carry real detail.
// The geometry is unchanged apart from split vertices at the region borders (same positions, normals, weights).
//   node tools/blight/hero-skin.mjs in.glb out.glb        (in: the forge's 2k model before KTX2 / meshopt)
import fs from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import sharp from 'sharp'
import { prune } from '@gltf-transform/functions'

// ---- tuning ----
export const HERO = {
  size: 4096,          // face and hands texture: long side (the short side follows the region's shape, at most 2048:
                       // the KTX2 encoder takes at most ~12 Mpix, so 4096 x 4096 can't be encoded)
  pad: 6,              // pixels of the 2048 source around each region, so filtering at the border finds skin
  pores: 0.07,         // how much pores darken the colour
  poreSpacing: 11,     // average pixels between pores at HERO.size (about 1 mm on the face)
  creases: 0.035,      // fine crease variation in the colour
  normalPores: 1.6,    // pore depth in the normal map
  normalCreases: 0.6,
  seed: 29,
  islandMin: 0.15,     // islands smaller than this share of a region's biggest island stay on the body
}
// ----------------

const FACE = /^Head$/
const HAND = /^(hand|thumb|index|middle|ring|pinky)_/

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) }

/** Fine detail height field (size x size, about 0..1 around 0): pores (pits) and creases. */
async function detailField(size, seed) {
  const r = rng(seed)
  const n = Math.round((size / HERO.poreSpacing) ** 2)
  const pits = new Uint8Array(size * size)
  for (let i = 0; i < n; i++) pits[(r() * size | 0) * size + (r() * size | 0)] = 255
  const pores = await sharp(pits, { raw: { width: size, height: size, channels: 1 } }).blur(1.1).raw().toBuffer()
  const small = 256, cr = new Uint8Array(small * small)
  for (let i = 0; i < cr.length; i++) cr[i] = r() * 255
  const creases = await sharp(cr, { raw: { width: small, height: small, channels: 1 } }).resize(size, size, { kernel: 'cubic' }).blur(2).raw().toBuffer()
  let pmax = 1
  for (let i = 0; i < pores.length; i++) if (pores[i] > pmax) pmax = pores[i]
  const h = new Float32Array(size * size), c = new Float32Array(size * size)
  for (let i = 0; i < h.length; i++) { const p = pores[i] / pmax; c[i] = creases[i] / 255 - 0.5; h[i] = -p * HERO.normalPores + c[i] * HERO.normalCreases; pores[i] = p * 255 }
  return { h, pore: pores, crease: c }
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const [inp, out] = process.argv.slice(2)
if (!inp || !out) { console.log('usage: hero-skin.mjs in.glb out.glb'); process.exit(1) }
const doc = await io.read(inp)
const root = doc.getRoot()
const skinMat = root.listMaterials().find((m) => m.getName() === 'mh_skin')
if (!skinMat) throw new Error('no mh_skin material')
const mesh = root.listMeshes().find((m) => m.listPrimitives().some((p) => p.getMaterial() === skinMat))
const prim = mesh.listPrimitives().find((p) => p.getMaterial() === skinMat)
const node = root.listNodes().find((n) => n.getMesh() === mesh)
const joints = node.getSkin().listJoints().map((j) => j.getName())

const A = (k) => prim.getAttribute(k)
const idx = prim.getIndices().getArray()
// the forge stores weights as normalized bytes and UVs as normalized 16-bit (tools/forge/optimize.py): use floats here
const deq = (a) => { const r = a.getArray(); if (!a.getNormalized()) return r; const m = r instanceof Uint8Array ? 255 : r instanceof Uint16Array ? 65535 : 1; return Float32Array.from(r, (x) => x / m) }
const J = A('JOINTS_0').getArray(), W = deq(A('WEIGHTS_0')), UV = deq(A('TEXCOORD_0'))
const share = (v, re) => { let s = 0; for (let k = 0; k < 4; k++) if (re.test(joints[J[v * 4 + k]])) s += W[v * 4 + k]; return s }
const side = (v) => { let l = 0, r = 0; for (let k = 0; k < 4; k++) { const n = joints[J[v * 4 + k]]; if (n.endsWith('_l')) l += W[v * 4 + k]; if (n.endsWith('_r')) r += W[v * 4 + k] } return l >= r ? 'l' : 'r' }

// classify triangles: face, hand_l, hand_r or body
const groups = { body: [], face: [], hand_l: [], hand_r: [] }
for (let t = 0; t < idx.length; t += 3) {
  const vs = [idx[t], idx[t + 1], idx[t + 2]]
  const f = vs.reduce((s, v) => s + share(v, FACE), 0) / 3, h = vs.reduce((s, v) => s + share(v, HAND), 0) / 3
  const g = f > 0.5 ? 'face' : h > 0.5 ? `hand_${side(vs[0])}` : 'body'
  groups[g].push(...vs)
}

// UV islands: each region keeps its islands of real size (the face, a hand); small islands skinned to the same bones
// (the mouth's inside, which sits elsewhere in the atlas) go back to the body so the hero texture isn't mostly empty
function islands(list) {
  const parent = new Map(), find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x) } return x }
  for (const v of list) if (!parent.has(v)) parent.set(v, v)
  for (let t = 0; t < list.length; t += 3) { const a = find(list[t]); for (const v of [list[t + 1], list[t + 2]]) { const b = find(v); if (a !== b) parent.set(b, a) } }
  const by = new Map()
  for (let t = 0; t < list.length; t += 3) { const r = find(list[t]); if (!by.has(r)) by.set(r, []); by.get(r).push(list[t], list[t + 1], list[t + 2]) }
  return [...by.values()].sort((a, b) => b.length - a.length)
}
function keepIslands(name) {
  const isl = islands(groups[name]); if (!isl.length) return []
  const keep = isl.filter((l) => l.length >= isl[0].length * HERO.islandMin)
  for (const l of isl) if (!keep.includes(l)) groups.body.push(...l)
  return keep
}

// source maps (2048)
const texOf = (info) => info && info.getImage()
const colTex = skinMat.getBaseColorTexture(), nrmTex = skinMat.getNormalTexture()
const colRaw = await sharp(Buffer.from(texOf(colTex))).removeAlpha().raw().toBuffer({ resolveWithObject: true })
const nrmRaw = await sharp(Buffer.from(texOf(nrmTex))).removeAlpha().raw().toBuffer({ resolveWithObject: true })
const SW = colRaw.info.width, SH = colRaw.info.height

/** UV bounding box of a triangle list, in source pixels (padded). */
function rect(list) {
  let u0 = 1, v0 = 1, u1 = 0, v1 = 0
  for (const v of list) { const u = UV[v * 2], w = UV[v * 2 + 1]; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, w); v1 = Math.max(v1, w) }
  const l = Math.max(0, Math.floor(u0 * SW) - HERO.pad), t = Math.max(0, Math.floor(v0 * SH) - HERO.pad)
  const r = Math.min(SW, Math.ceil(u1 * SW) + HERO.pad), b = Math.min(SH, Math.ceil(v1 * SH) + HERO.pad)
  return { left: l, top: t, width: r - l, height: b - t }
}

/** Build one hero texture pair from slots [{ list }] placed side by side, each the full height. */
async function heroMaps(slots, seed) {
  for (const s of slots) s.rect = rect(s.list)
  const wsum = slots.reduce((a, s) => a + s.rect.width, 0), hmax = Math.max(...slots.map((s) => s.rect.height))
  const aspect = wsum / hmax, pow2 = (x) => 2 ** Math.ceil(Math.log2(Math.max(1, x)))
  const TW = aspect <= 1 ? Math.min(2048, pow2(HERO.size * aspect)) : HERO.size
  const TH = aspect <= 1 ? HERO.size : Math.min(2048, pow2(HERO.size / aspect))
  let acc = 0
  for (const s of slots) { s.x0 = acc / wsum; acc += s.rect.width; s.x1 = acc / wsum }
  const col = Buffer.alloc(TW * TH * 3), nrm = Buffer.alloc(TW * TH * 3)
  for (const s of slots) {
    const x = Math.round(s.x0 * TW), w = Math.round(s.x1 * TW) - x
    const crop = async (raw) => sharp(raw.data, { raw: { width: SW, height: SH, channels: 3 } }).extract(s.rect).resize(w, TH, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer()
    const c = await crop(colRaw), n = await crop(nrmRaw)
    for (let y = 0; y < TH; y++) { c.copy(col, (y * TW + x) * 3, y * w * 3, (y + 1) * w * 3); n.copy(nrm, (y * TW + x) * 3, y * w * 3, (y + 1) * w * 3) }
  }
  const S = Math.max(TW, TH)
  // detail: pores and creases over the whole texture (one field, cut to the texture's shape)
  const { h, pore, crease } = await detailField(S, seed)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    const i = y * TW + x, f = y * S + x
    const k = 1 - (pore[f] / 255) * HERO.pores + crease[f] * HERO.creases
    for (let ch = 0; ch < 3; ch++) col[i * 3 + ch] = Math.max(0, Math.min(255, col[i * 3 + ch] * k))
    const dx = (h[y * S + Math.min(TW - 1, x + 1)] - h[y * S + Math.max(0, x - 1)]) * 0.5
    const dy = (h[Math.min(TH - 1, y + 1) * S + x] - h[Math.max(0, y - 1) * S + x]) * 0.5
    const nx = nrm[i * 3] / 127.5 - 1 - dx, ny = nrm[i * 3 + 1] / 127.5 - 1 + dy, nz = nrm[i * 3 + 2] / 127.5 - 1
    const L = Math.hypot(nx, ny, nz) || 1
    nrm[i * 3] = (nx / L * 0.5 + 0.5) * 255; nrm[i * 3 + 1] = (ny / L * 0.5 + 0.5) * 255; nrm[i * 3 + 2] = (nz / L * 0.5 + 0.5) * 255
  }
  const png = (b) => sharp(b, { raw: { width: TW, height: TH, channels: 3 } }).png({ compressionLevel: 6 }).toBuffer()
  return { col: await png(col), nrm: await png(nrm), size: [TW, TH] }
}

/** A new primitive for a triangle list: own vertices (copied), UVs remapped into its slot. */
function splitPrim(slots, mat) {
  const used = new Map(); const order = []
  for (const s of slots) for (const v of s.list) if (!used.has(v)) { used.set(v, order.length); order.push([v, s]) }
  const p = doc.createPrimitive().setMaterial(mat)
  for (const sem of prim.listSemantics()) {
    const a = prim.getAttribute(sem), src = a.getArray(), n = a.getElementSize()
    const dst = new src.constructor(order.length * n)
    order.forEach(([v], i) => { for (let k = 0; k < n; k++) dst[i * n + k] = src[v * n + k] })
    if (sem === 'TEXCOORD_0') order.forEach(([v, s], i) => {
      // into the slot, then back into the accessor's own encoding (normalized 16-bit from the forge, or floats)
      const r = s.rect, q = a.getNormalized() ? 65535 : 0
      const u = Math.min(1, Math.max(0, s.x0 + (s.x1 - s.x0) * ((UV[v * 2] * SW - r.left) / r.width)))
      const w = Math.min(1, Math.max(0, (UV[v * 2 + 1] * SH - r.top) / r.height))
      dst[i * 2] = q ? Math.round(u * q) : u; dst[i * 2 + 1] = q ? Math.round(w * q) : w
    })
    p.setAttribute(sem, doc.createAccessor().setType(a.getType()).setArray(dst).setNormalized(a.getNormalized()).setBuffer(a.getBuffer()))
  }
  const ind = []
  for (const s of slots) for (const v of s.list) ind.push(used.get(v))
  p.setIndices(doc.createAccessor().setType('SCALAR').setArray(order.length > 65535 ? new Uint32Array(ind) : new Uint16Array(ind)).setBuffer(prim.getIndices().getBuffer()))
  return p
}

function heroMaterial(name, maps) {
  const m = skinMat.clone().setName(name)
  const ct = doc.createTexture(name + '_col').setImage(new Uint8Array(maps.col)).setMimeType('image/png')
  const nt = doc.createTexture(name + '_nrm').setImage(new Uint8Array(maps.nrm)).setMimeType('image/png')
  m.setBaseColorTexture(ct).setNormalTexture(nt)
  m.getBaseColorTextureInfo().copy(skinMat.getBaseColorTextureInfo())
  m.getNormalTextureInfo().copy(skinMat.getNormalTextureInfo())
  return m
}

const t0 = Date.now()
const faceSlots = keepIslands('face').map((list) => ({ list }))
const handSlots = [...keepIslands('hand_l'), ...keepIslands('hand_r')].map((list) => ({ list }))
const faceMaps = await heroMaps(faceSlots, HERO.seed), handMaps = await heroMaps(handSlots, HERO.seed + 1)
const faceMat = heroMaterial('mh_skin_face', faceMaps)
const handMat = heroMaterial('mh_skin_hands', handMaps)
// body keeps the original primitive, with only its own triangles
prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(prim.getIndices().getArray().constructor.from(groups.body)).setBuffer(prim.getIndices().getBuffer()))
mesh.addPrimitive(splitPrim(faceSlots, faceMat))
mesh.addPrimitive(splitPrim(handSlots, handMat))
// drop what the split left unused (the old skin index list: ~90 KB of dead download)
await doc.transform(prune())
fs.writeFileSync(out, await io.writeBinary(doc))
const tex = (s, m) => s.map((x) => `${x.rect.width}x${x.rect.height}`).join('+') + ` px of ${SW} -> ${m.size.join('x')}`
const tri = (sl) => sl.reduce((a, x) => a + x.list.length / 3, 0)
const report = { body: groups.body.length / 3, face: tri(faceSlots), hands: tri(handSlots), faceTex: tex(faceSlots, faceMaps), handTex: tex(handSlots, handMaps) }
console.log(`hero: ${JSON.stringify(report)}, ${((Date.now() - t0) / 1000).toFixed(1)} s`)
