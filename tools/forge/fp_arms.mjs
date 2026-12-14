// First-person arms from the Elemental Bastions captain (Quaternius base character, CC0): his hands,
// nails and the sleeves of his under-suit, cut out of the full model with the same skeleton (UAL bone
// names, as every Fogline soldier). The game dyes the sleeves khaki wool (viewmodel.ts).
//
//   python3 tools/forge/fp_arms_wool.py /tmp      (khaki wool from the caban scan)
//   node tools/forge/fp_arms.mjs <elemental-bastions>/public/models/rigged/Fire.glb public/models/fp_arms.raw.glb
//   node tools/forge/pack.mjs compress public/models/fp_arms.raw.glb public/models/fp_arms.glb
//
// Copied from Elemental Bastions, never changed there.
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { prune, dequantize } from '@gltf-transform/functions'
import { MeshoptDecoder } from 'meshoptimizer'

import { readFileSync } from 'node:fs'
const [src, out, wool = '/tmp'] = process.argv.slice(2)
await MeshoptDecoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
const doc = await io.read(src)
await doc.transform(dequantize())
const root = doc.getRoot()
for (const e of root.listExtensionsUsed()) if (e instanceof EXTMeshoptCompression || e instanceof KHRMeshQuantization) e.dispose()

const KEEP = ['fire_hand_skin', 'fire_hand_nail', 'fire_fabric']
// sleeve: triangles mostly on the arm bones (the upper arm from just below the shoulder seam)
const ARM = /^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)_/
const skin = root.listSkins()[0]
const names = skin.listJoints().map((j) => j.getName())
let tris = 0
for (const mesh of root.listMeshes()) {
  for (const p of mesh.listPrimitives()) {
    const name = p.getMaterial()?.getName() ?? ''
    if (!KEEP.includes(name)) { mesh.removePrimitive(p); p.dispose(); continue }
    if (name === 'fire_fabric') {
      const J = p.getAttribute('JOINTS_0'), W = p.getAttribute('WEIGHTS_0'), I = p.getIndices()
      const n = J.getCount(), arm = new Float32Array(n), j = [], w = []
      for (let v = 0; v < n; v++) {
        J.getElement(v, j); W.getElement(v, w)
        let a = 0, s = 0
        for (let k = 0; k < 4; k++) { s += w[k]; if (ARM.test(names[j[k]])) a += w[k] }
        arm[v] = s > 0 ? a / s : 0
      }
      const idx = I.getArray(), keep = []
      for (let t = 0; t < idx.length; t += 3) if (arm[idx[t]] > 0.3 && arm[idx[t + 1]] > 0.3 && arm[idx[t + 2]] > 0.3) keep.push(idx[t], idx[t + 1], idx[t + 2])
      I.setArray(new Uint32Array(keep))
      cuff(p, names, skin)
      // dyed khaki: the scanned wool for colour and weave (the captain's suit was black)
      const m = p.getMaterial()
      const tex = (f, mime) => doc.createTexture(f).setImage(readFileSync(wool + '/' + f)).setMimeType(mime)
      m.setBaseColorTexture(tex('wool_khaki.jpg', 'image/jpeg')).setNormalTexture(tex('wool_nor.jpg', 'image/jpeg')).setNormalScale(1).setRoughnessFactor(0.95)
      for (const e of m.listExtensions()) e.dispose()
      for (const info of [m.getBaseColorTextureInfo(), m.getNormalTextureInfo()]) info.setWrapS(10497).setWrapT(10497)
    }
    tris += p.getIndices().getCount() / 3
  }
}
for (const a of root.listAnimations()) a.dispose()

/**
 * The captain's sleeves stop short of the wrist (his gauntlets covered the gap): stretch the last part of
 * each sleeve down over the wrist to just past the hand bone, and open it a little (a wool cuff).
 */
function cuff(p, names, skin) {
  const ibm = skin.getInverseBindMatrices().getArray()
  const at = (bone) => { // bind position of a bone: inverse of its inverse bind matrix, translation part
    const i = names.indexOf(bone), m = ibm.subarray(i * 16, i * 16 + 16)
    return invTranslate(m)
  }
  const P = p.getAttribute('POSITION'), N = P.getCount(), v = [0, 0, 0]
  for (const s of ['l', 'r']) {
    const e = at('lowerarm_' + s), h = at('hand_' + s)
    const ax = h.map((x, k) => x - e[k]), len = Math.hypot(...ax), d = ax.map((x) => x / len)
    let maxT = 0
    const mine = []
    for (let i = 0; i < N; i++) {
      P.getElement(i, v)
      const r = v.map((x, k) => x - e[k]), t = (r[0] * d[0] + r[1] * d[1] + r[2] * d[2]) / len
      const off = r.map((x, k) => x - t * len * d[k])
      if (t > 0.2 && t < 1.4 && Math.hypot(...off) < 0.09) { mine.push([i, t, off]); maxT = Math.max(maxT, t) }
    }
    const to = 1.06, from = 0.6 // stretch t in [from, maxT] onto [from, to]
    for (const [i, t, off] of mine) {
      if (t <= from) continue
      const u = (t - from) / (maxT - from), nt = from + u * (to - from), open = 1 + 0.1 * u * u
      P.setElement(i, e.map((x, k) => x + d[k] * nt * len + off[k] * open))
    }
    console.log('cuff', s, 'sleeve ended at', maxT.toFixed(2), 'of the forearm, now', to)
  }
}
function invTranslate(m) {
  // m is column-major 4x4 rigid (rotation R, translation t): inverse translation = -R^T t
  const t = [m[12], m[13], m[14]]
  return [0, 1, 2].map((c) => -(m[c * 4] * t[0] + m[c * 4 + 1] * t[1] + m[c * 4 + 2] * t[2]))
}
await doc.transform(prune())
await io.write(out, doc)
console.log('fp arms', tris, 'triangles ->', out)
