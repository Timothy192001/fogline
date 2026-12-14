// The soldier trial: the Elemental Bastions captain (Quaternius base character, CC0) in Fogline's uniform.
// His face, eyes, brows, hair and hands are kept; his samurai armour, under-suit and topknot go. The Forge
// soldier's uniform (tunic, webbing, trousers, puttees, boots: soldier_1.glb) is moved onto his skeleton:
// both use the same 65 UAL bones but with different bind poses (the captain is taller, his shoulders
// higher), so every vertex is carried with its own bones from the soldier's bind pose to the captain's
// (linear blend skinning with M = captainBind * soldierInverseBind per bone), normals too.
//
//   node tools/forge/eb_soldier.mjs <elemental-bastions>/public/models/rigged/Fire.glb public/models/soldier_1.glb out.raw.glb
//   node tools/forge/pack.mjs compress out.raw.glb public/models/eb_soldier.glb (and pack.mjs lod for .lod / .far)
//
// Copied from Elemental Bastions, never changed there.
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { prune, dequantize, mergeDocuments, unpartition } from '@gltf-transform/functions'
import { MeshoptDecoder } from 'meshoptimizer'

const [capFile, solFile, out] = process.argv.slice(2)
await MeshoptDecoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
const doc = await io.read(capFile)
const sol = await io.read(solFile)
for (const d of [doc, sol]) await d.transform(dequantize())

const root = doc.getRoot()
const capSkin = root.listSkins()[0]
const capMesh = root.listMeshes()[0]
const capNames = capSkin.listJoints().map((j) => j.getName())
const capIbm = capSkin.getInverseBindMatrices().getArray().slice()

// the captain: keep the man, lose the armour
// (not his separate nails: a draw call per man for something seen at arm's length only in first person)
const KEEP = ['fire_face_skin', 'fire_eyes', 'fire_brows', 'fire_hair', 'fire_hand_skin']
for (const p of capMesh.listPrimitives()) {
  if (KEEP.includes(p.getMaterial()?.getName() ?? '')) continue
  capMesh.removePrimitive(p); p.dispose()
}

// his hair is a close crop that sits under a helmet: named so the kit code (gear.ts hides 'hair' under a
// helmet, for the longer cuts) leaves it showing below the brim
for (const p of capMesh.listPrimitives()) if (p.getMaterial()?.getName() === 'fire_hair') p.getMaterial().setName('fire_crop')

// the soldier's uniform, carried across
const solSkin = sol.getRoot().listSkins()[0]
const solNames = solSkin.listJoints().map((j) => j.getName())
const solIbm = solSkin.getInverseBindMatrices().getArray().slice()
const map = mergeDocuments(doc, sol)
const merged = [...map.values()]
let tris = 0
for (const sp of sol.getRoot().listMeshes()[0].listPrimitives()) {
  if (sp.getMaterial()?.getName() !== 'mh_outfit') continue
  const p = map.get(sp)
  const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), J = p.getAttribute('JOINTS_0'), W = p.getAttribute('WEIGHTS_0')
  const j = [0, 0, 0, 0], w = [0, 0, 0, 0], v = [0, 0, 0], n = [0, 0, 0]
  for (let i = 0; i < P.getCount(); i++) {
    J.getElement(i, j); W.getElement(i, w); P.getElement(i, v)
    if (N) N.getElement(i, n)
    const s = w[0] + w[1] + w[2] + w[3] || 1
    const vo = [0, 0, 0], no = [0, 0, 0], jn = [0, 0, 0, 0]
    for (let k = 0; k < 4; k++) {
      const name = solNames[j[k]], ci = capNames.indexOf(name)
      if (ci < 0) throw new Error('no bone ' + name + ' on the captain')
      jn[k] = ci
      if (!w[k]) continue
      const M = mul(invert(capIbm.subarray(ci * 16, ci * 16 + 16)), solIbm.subarray(j[k] * 16, j[k] * 16 + 16))
      const a = w[k] / s
      for (let r = 0; r < 3; r++) {
        vo[r] += a * (M[r] * v[0] + M[4 + r] * v[1] + M[8 + r] * v[2] + M[12 + r])
        no[r] += a * (M[r] * n[0] + M[4 + r] * n[1] + M[8 + r] * n[2])
      }
    }
    P.setElement(i, vo)
    if (N) { const l = Math.hypot(...no) || 1; N.setElement(i, no.map((x) => x / l)) }
    J.setElement(i, jn)
  }
  // detach from the soldier's mesh (prune drops the rest of him) and put it on the captain
  for (const parent of p.listParents()) if (parent.propertyType === 'Mesh') parent.removePrimitive(p)
  capMesh.addPrimitive(p)
  tris += p.getIndices().getCount() / 3
}
// the rest of the soldier: his scene, nodes, skin and body
for (const prop of merged) if (['Scene', 'Node', 'Skin', 'Mesh', 'Animation'].includes(prop.propertyType) && !prop.isDisposed()) prop.dispose()
for (const a of root.listAnimations()) a.dispose()
for (const e of root.listExtensionsUsed()) if (e instanceof EXTMeshoptCompression || e instanceof KHRMeshQuantization) e.dispose()
await doc.transform(prune(), unpartition())
for (const p of capMesh.listPrimitives()) tris += p.getMaterial().getName() === 'mh_outfit' ? 0 : p.getIndices().getCount() / 3
await io.write(out, doc)
console.log('eb soldier', tris, 'triangles ->', out)

// column-major 4x4 helpers
function mul(a, b) {
  const o = new Float64Array(16)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s }
  return o
}
function invert(m) {
  // rigid + uniform scale: inverse of [R t] is [R^-1, -R^-1 t]; R^-1 = R^T / s^2
  const s2 = m[0] * m[0] + m[1] * m[1] + m[2] * m[2]
  const o = new Float64Array(16)
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[c * 4 + r] = m[r * 4 + c] / s2
  for (let r = 0; r < 3; r++) o[12 + r] = -(o[r] * m[12] + o[4 + r] * m[13] + o[8 + r] * m[14])
  o[15] = 1
  return o
}
