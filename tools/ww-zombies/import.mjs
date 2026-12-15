// Bring the WW2 zombie variants (GameCharacterStudio's web exports) into public/models/ in the shape the horde needs:
//
//   node tools/ww-zombies/import.mjs [source folder]     default ~/GameCharacterStudio/04_Exports/zombie_soldier/web
//
// The exports are 5-6 draws and 11.6k / 5.3k / 1.9k triangles a body, each mesh quantized in its own space. A horde of
// 22 needs what the Rocketbox dead cost (INTEGRATION_WW2_ZOMBIES.md, "Asset contract"), so each level is rebuilt:
// - all meshes in one bind space (metres, feet on y 0), one skin, one set of inverse binds shared by the three levels
//   (the game draws .lod/.far on LOD0's skeleton; the bind-pose shaders, mud, stains and folds, work in metres);
// - merged by material: mh_skin (head + hands), mh_outfit (uniform + boots), and the helmet on its own up close only;
//   uniform and gear share one atlas (uniform above, gear at half height below);
// - simplified to TRIS; textures resized to TEX; face morphs and constant animation tracks dropped (nothing plays them).
// Safe to re-run whenever the exports change. `node tools/ww-zombies/check.mjs` (npm run size) checks the result.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Document, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions'
import { prune, quantize, reorder, resample } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import sharp from 'sharp'

// ---- tuning ----
/** Triangles per part and level. The head at LOD0 starts from the export's LOD1 head (3.5k; its LOD0 head is 7k). */
const TRIS = {
  '': { head: 3450, hands: 620, jacket: 1708, legs: 1140, boots: 468, helmet: 575 },
  '.lod': { head: 820, hands: 190, jacket: 520, legs: 360, boots: 130, helmet: 140 },
  '.far': { head: 340, hands: 70, jacket: 240, legs: 160, boots: 60, helmet: 60 },
}
/** Widths: the outfit atlas is TEX.outfit x 1.5 TEX.outfit; ORM (blurry stuff) is half of everything. */
const TEX = { '': { outfit: 1024, skin: 1024 }, '.lod': { outfit: 512, skin: 512 }, '.far': { outfit: 256, skin: 256 } }
/** Colour lift. The game darkens every dead body itself (look-flesh.ts, look-people.ts: pallor, grime, mud, old blood) and
 *  these textures are already dead and dirty: without it faces are near black. Brings them to the Rocketbox dead's average. */
const LIFT = { skin: 1.4, uniform: 1.25, gear: 1.2 }
const QUALITY = { '': { color: 82, normal: 85, orm: 78 }, '.lod': { color: 76, normal: 76, orm: 70 }, '.far': { color: 72, normal: 70, orm: 65 } }
// ----------------

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '../..')
const SRC = process.argv[2] ?? path.join(os.homedir(), 'GameCharacterStudio/04_Exports/zombie_soldier/web')
const OUT = path.join(ROOT, 'public/models')
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready])
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })

const partOf = (n) => (/Head/.test(n) ? 'head' : /Hands/.test(n) ? 'hands' : /Torso/.test(n) ? 'jacket' : /Legs/.test(n) ? 'legs' : /Boots/.test(n) ? 'boots' : /Helmet/.test(n) ? 'helmet' : null)

// column-major 4x4
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o }
/** Inverse of a rotation + uniform scale + translation matrix. */
function invert(m) {
  const s2 = m[0] ** 2 + m[1] ** 2 + m[2] ** 2, o = new Array(16).fill(0)
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[c * 4 + r] = m[r * 4 + c] / s2
  for (let r = 0; r < 3; r++) o[12 + r] = -(o[r] * m[12] + o[4 + r] * m[13] + o[8 + r] * m[14])
  o[15] = 1
  return o
}

/** Every mesh of a file as plain arrays in metres (bind pose), by part, and its materials' textures. */
function read(doc, joints) {
  const parts = {}, tex = {}
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    const id = partOf(mesh.getName())
    if (!id) throw new Error(`unknown mesh ${mesh.getName()}`)
    const prim = mesh.listPrimitives()[0], skin = node.getSkin(), sj = skin.listJoints(), ibm = skin.getInverseBindMatrices()
    if (sj.map((j) => j.getName()).join() !== joints.join()) throw new Error(`${mesh.getName()}: joint order differs`)
    // quantized space -> metres: joint rest world x inverse bind, the same for every joint if rest = bind pose
    const Q = mul(sj[0].getWorldMatrix(), ibm.getElement(0, []))
    sj.forEach((j, i) => { const q = mul(j.getWorldMatrix(), ibm.getElement(i, [])); q.forEach((v, k) => { if (Math.abs(v - Q[k]) > 2e-3) throw new Error(`${mesh.getName()}: ${j.getName()} rest pose is not the bind pose (${(v - Q[k]).toFixed(4)})`) }) })
    const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), T = prim.getAttribute('TEXCOORD_0'), J = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0')
    const n = P.getCount(), out = { p: [], n: [], t: [], j: [], w: [], i: [...prim.getIndices().getArray()] }, e = []
    for (let i = 0; i < n; i++) {
      P.getElement(i, e); for (let r = 0; r < 3; r++) out.p.push(Q[r] * e[0] + Q[4 + r] * e[1] + Q[8 + r] * e[2] + Q[12 + r])
      N.getElement(i, e); const l = Math.hypot(e[0], e[1], e[2]) || 1; out.n.push(e[0] / l, e[1] / l, e[2] / l)
      T.getElement(i, e); out.t.push(e[0], e[1])
      J.getElement(i, e); out.j.push(...e.slice(0, 4))
      W.getElement(i, e); out.w.push(...e.slice(0, 4))
    }
    parts[id] = out
    const m = prim.getMaterial(), set = id === 'head' || id === 'hands' ? 'skin' : id === 'jacket' || id === 'legs' ? 'uniform' : 'gear'
    tex[set] ??= { color: m.getBaseColorTexture().getImage(), normal: m.getNormalTexture().getImage(), orm: m.getMetallicRoughnessTexture().getImage(), cutoff: m.getAlphaCutoff() }
  }
  return { parts, tex }
}

function simplify(g, tris) {
  let idx = new Uint32Array(g.i)
  if (idx.length / 3 > tris) {
    const pos = new Float32Array(g.p)
    for (const err of [0.02, 0.05, 0.1, 0.3, 1]) { [idx] = MeshoptSimplifier.simplify(new Uint32Array(g.i), pos, 3, tris * 3, err); if (idx.length <= tris * 3 * 1.04) break }
    // loose shells (hair cards, boot straps) can stop it short: let it drop them
    if (idx.length > tris * 3 * 1.04) [idx] = MeshoptSimplifier.simplifySloppy(new Uint32Array(g.i), pos, 3, tris * 3, 0.1)
  }
  const map = new Map(), o = { p: [], n: [], t: [], j: [], w: [], i: [] }
  for (const v of idx) {
    if (!map.has(v)) {
      map.set(v, map.size)
      o.p.push(...g.p.slice(v * 3, v * 3 + 3)); o.n.push(...g.n.slice(v * 3, v * 3 + 3)); o.t.push(...g.t.slice(v * 2, v * 2 + 2))
      o.j.push(...g.j.slice(v * 4, v * 4 + 4)); o.w.push(...g.w.slice(v * 4, v * 4 + 4))
    }
    o.i.push(map.get(v))
  }
  return o
}

function merge(list) {
  const o = { p: [], n: [], t: [], j: [], w: [], i: [] }
  for (const g of list) { const base = o.p.length / 3; for (const k of ['p', 'n', 't', 'j', 'w']) for (const v of g[k]) o[k].push(v); for (const v of g.i) o.i.push(v + base) }
  return o
}
/** Into the atlas: the uniform has the top two thirds, the gear the bottom third. */
const atlasUv = (g, gear) => ({ ...g, t: g.t.map((v, i) => (i % 2 === 0 ? v : gear ? 2 / 3 + v / 3 : v * 2 / 3)) })

const lift = (s, kind, set) => (kind === 'color' ? s.linear(set === 'skin' ? [LIFT.skin, LIFT.skin, LIFT.skin, 1] : LIFT[set], set === 'skin' ? [0, 0, 0, 0] : 0) : s)
async function atlas(tex, kind, w, q) {
  const up = await lift(sharp(tex.uniform[kind]), kind, 'uniform').removeAlpha().resize(w, w, { fit: 'fill' }).png().toBuffer()
  const low = await lift(sharp(tex.gear[kind]), kind, 'gear').resize(w, w / 2, { fit: 'fill' }).removeAlpha().png().toBuffer()
  return sharp({ create: { width: w, height: w * 1.5, channels: 3, background: '#000' } }).composite([{ input: up, left: 0, top: 0 }, { input: low, left: 0, top: w }]).webp({ quality: q[kind], effort: 6 }).toBuffer()
}
const image = (buf, kind, w, q) => { const s = lift(sharp(buf), kind, 'skin').resize(w, w, { fit: 'fill' }); return (kind === 'color' ? s : s.removeAlpha()).webp({ quality: q[kind], alphaQuality: 90, effort: 6 }).toBuffer() }

async function build(id, level, parts, tex, joints, rig) {
  const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene(id)
  doc.createExtension(EXTTextureWebP).setRequired(true)
  const T = TRIS[level], size = TEX[level], cut = {}
  for (const [k, g] of Object.entries(parts)) cut[k] = simplify(g, T[k])
  // the skeleton, as exported
  const bones = new Map()
  for (const j of rig) bones.set(j.name, doc.createNode(j.name).setTranslation(j.t).setRotation(j.r).setScale(j.s))
  for (const j of rig) j.parent ? bones.get(j.parent).addChild(bones.get(j.name)) : scene.addChild(bones.get(j.name))
  const ibm = joints.flatMap((n) => invert(bones.get(n).getWorldMatrix()))
  const skin = doc.createSkin('zombie').setSkeleton(bones.get(joints[0])).setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(new Float32Array(ibm)).setBuffer(buf))
  for (const n of joints) skin.addJoint(bones.get(n))

  const mat = async (name, set, w, double) => {
    const get = (k, ww) => (set === 'outfit' ? atlas(tex, k, ww, QUALITY[level]) : image(tex[set][k], k, ww, QUALITY[level]))
    const t = async (k, ww) => doc.createTexture(`${set}_${k}`).setMimeType('image/webp').setImage(new Uint8Array(await get(k, ww)))
    const orm = await t('orm', w / 2)
    return doc.createMaterial(name).setBaseColorTexture(await t('color', w)).setNormalTexture(await t('normal', w)).setMetallicRoughnessTexture(orm).setOcclusionTexture(orm).setRoughnessFactor(1).setMetallicFactor(1).setDoubleSided(double)
  }
  const outfit = await mat('mh_outfit', 'outfit', size.outfit, true)
  const flesh = (await mat('mh_skin', 'skin', size.skin, true)).setAlphaMode('MASK').setAlphaCutoff(tex.skin.cutoff)
  const clothes = [cut.jacket, cut.legs].map((g) => atlasUv(g, false)).concat(atlasUv(cut.boots, true))
  const prims = [[flesh, merge([cut.head, cut.hands])]]
  if (cut.helmet && level === '') {
    // its own material up close: the cloth shader (weave, folds, dark inside) is wrong on steel
    const steel = outfit.clone().setName('ww_helmet')
    prims.unshift([steel, atlasUv(cut.helmet, true)])
  } else if (cut.helmet) clothes.push(atlasUv(cut.helmet, true))
  prims.unshift([outfit, merge(clothes)])
  const mesh = doc.createMesh('body')
  for (const [m, g] of prims) {
    const a = (type, A, arr) => doc.createAccessor().setType(type).setArray(new A(arr)).setBuffer(buf)
    mesh.addPrimitive(doc.createPrimitive().setMaterial(m).setIndices(a('SCALAR', Uint16Array, g.i))
      .setAttribute('POSITION', a('VEC3', Float32Array, g.p)).setAttribute('NORMAL', a('VEC3', Float32Array, g.n)).setAttribute('TEXCOORD_0', a('VEC2', Float32Array, g.t))
      .setAttribute('JOINTS_0', a('VEC4', Uint8Array, g.j)).setAttribute('WEIGHTS_0', a('VEC4', Float32Array, g.w)))
  }
  scene.addChild(doc.createNode('body').setMesh(mesh).setSkin(skin))
  return { doc, buf, bones }
}

/** The clips, without the tracks that never move (all scales, every position but the hips'). */
function addClips(src, { doc, buf, bones }) {
  let kept = 0, dropped = 0
  for (const an of src.getRoot().listAnimations()) {
    const out = doc.createAnimation(an.getName())
    for (const ch of an.listChannels()) {
      const node = ch.getTargetNode(), p = ch.getTargetPath(), sp = ch.getSampler(), v = sp.getOutput(), e = []
      const rest = p === 'translation' ? node.getTranslation() : p === 'scale' ? node.getScale() : null
      if (rest) {
        let off = 0
        for (let i = 0; i < v.getCount(); i++) { v.getElement(i, e); for (let k = 0; k < 3; k++) off = Math.max(off, Math.abs(e[k] - rest[k])) }
        if (off < 2e-3) { dropped++; continue }
      }
      kept++
      const flat = []
      for (let i = 0; i < v.getCount(); i++) { v.getElement(i, e); flat.push(...e) }
      const tin = []
      for (let i = 0; i < sp.getInput().getCount(); i++) tin.push(sp.getInput().getScalar(i))
      const s = doc.createAnimationSampler().setInterpolation(sp.getInterpolation())
        .setInput(doc.createAccessor().setType('SCALAR').setArray(new Float32Array(tin)).setBuffer(buf))
        .setOutput(doc.createAccessor().setType(v.getType()).setArray(new Float32Array(flat)).setBuffer(buf))
      out.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(bones.get(node.getName())).setTargetPath(p).setSampler(s))
    }
  }
  return `${kept} tracks (${dropped} constant ones dropped)`
}

async function save(doc, file) {
  await doc.transform(resample({ tolerance: 1e-4 }), prune({ keepLeaves: true, keepAttributes: true }), reorder({ encoder: MeshoptEncoder, target: 'performance' }),
    quantize({ pattern: /^(NORMAL|TEXCOORD|WEIGHTS|JOINTS)(_\d+)?$/, quantizeNormal: 8, quantizeTexcoord: 14, quantizeWeight: 8 }))
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER })
  await io.write(file, doc)
}

for (const id of ['zombie_ww_a', 'zombie_ww_b', 'zombie_ww_c']) {
  const src = {}
  for (const l of ['', '.lod', '.far']) src[l] = await io.read(path.join(SRC, `${id}${l}.glb`))
  const sk = src[''].getRoot().listSkins()[0], joints = sk.listJoints().map((j) => j.getName())
  const rig = sk.listJoints().map((j) => { const p = j.getParentNode(); return { name: j.getName(), parent: p && joints.includes(p.getName()) ? p.getName() : null, t: j.getTranslation(), r: j.getRotation(), s: j.getScale() } })
  const data = {}
  for (const l of ['', '.lod', '.far']) data[l] = read(src[l], joints)
  const near = { ...data[''].parts, head: data['.lod'].parts.head }
  for (const l of ['', '.lod', '.far']) {
    const b = await build(id, l, l === '' ? near : data[l].parts, data[''].tex, joints, rig)
    const clips = l === '' ? addClips(src[''], b) : ''
    const file = path.join(OUT, `${id}${l}.glb`)
    await save(b.doc, file)
    let tris = 0, draws = 0
    for (const m of b.doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { tris += p.getIndices().getCount() / 3; draws++ }
    console.log(`${path.basename(file).padEnd(22)} ${String(tris).padStart(5)} tris  ${draws} draws  ${(fs.statSync(file).size / 1024).toFixed(0).padStart(5)} KB  ${clips}`)
  }
  // the game's .json (INTEGRATION_WW2_ZOMBIES.md): `gear` stays empty (the helmet is in the model), clips embedded
  const m = JSON.parse(fs.readFileSync(path.join(SRC, `${id}.json`), 'utf8'))
  const meta = {
    name: m.name, id, model: `${id}.glb`, lod: `${id}.lod.glb`, far: `${id}.far.glb`,
    height: m.height, builtHeight: m.builtHeight, rig: 'mixamo', kind: 'zombie', gear: {},
    rootSpeeds: Object.fromEntries(Object.entries(m.clips).map(([k, c]) => [k, c.speed_mps ?? 0])),
    source: `${m.source}; packed by tools/ww-zombies/import.mjs, see CREDITS.md`,
  }
  fs.writeFileSync(path.join(OUT, `${id}.json`), JSON.stringify(meta, null, 2) + '\n')
}
