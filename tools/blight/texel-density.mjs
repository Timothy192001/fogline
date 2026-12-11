// Texel density of forge characters (Step 29.3): texture pixels across 1 cm of skin, for the face, the hands and the
// forearm, measured on the model files themselves (bind pose, UVs, the skin materials' colour map sizes).
//   node tools/blight/texel-density.mjs <model.glb>... [--json out.json]
// Regions (by skin weights): face = skinned to Head, in front of the eyes' plane minus 3 cm and within 9 cm of eye
// height; hands = hand and finger bones; forearm = lowerarm bones. Reports the median over each region's triangles
// (area-weighted), in texels per cm.
import fs from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import sharp from 'sharp'

await MeshoptDecoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })

async function imageSize(tex) {
  const img = tex.getImage()
  if (tex.getMimeType() === 'image/ktx2') { const dv = new DataView(img.buffer, img.byteOffset); return [dv.getUint32(20, true), dv.getUint32(24, true)] }
  const m = await sharp(Buffer.from(img)).metadata(); return [m.width, m.height]
}
const deq = (a) => { const r = a.getArray(); if (!a.getNormalized()) return r; const m = r instanceof Uint8Array ? 255 : r instanceof Uint16Array ? 65535 : r instanceof Int8Array ? 127 : r instanceof Int16Array ? 32767 : 1; return Float32Array.from(r, (x) => x / m) }

export async function measure(file) {
  const doc = await io.read(file), root = doc.getRoot()
  const out = { face: [], hands: [], forearm: [] }
  let eye = null
  for (const node of root.listNodes()) {
    const mesh = node.getMesh(); if (!mesh || !node.getSkin()) continue
    const eyes = mesh.listPrimitives().find((p) => p.getMaterial()?.getName() === 'fire_eyes')
    if (eyes) { const P = deq(eyes.getAttribute('POSITION')); let x = 0, y = 0, z = 0; const n = P.length / 3; for (let i = 0; i < n; i++) { x += P[i * 3]; y += P[i * 3 + 1]; z += P[i * 3 + 2] } eye = [x / n, y / n, z / n] }
  }
  for (const node of root.listNodes()) {
    const mesh = node.getMesh(); if (!mesh || !node.getSkin()) continue
    const joints = node.getSkin().listJoints().map((j) => j.getName())
    for (const p of mesh.listPrimitives()) {
      const mat = p.getMaterial(); if (!mat || !/^mh_skin/.test(mat.getName())) continue
      const [tw, th] = await imageSize(mat.getBaseColorTexture())
      const P = deq(p.getAttribute('POSITION')), UV = deq(p.getAttribute('TEXCOORD_0')), J = p.getAttribute('JOINTS_0').getArray(), W = deq(p.getAttribute('WEIGHTS_0'))
      const idx = p.getIndices().getArray()
      const share = (v, re) => { let s = 0; for (let k = 0; k < 4; k++) if (re.test(joints[J[v * 4 + k]])) s += W[v * 4 + k]; return s }
      for (let t = 0; t < idx.length; t += 3) {
        const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]]
        const avg = (re) => (share(a, re) + share(b, re) + share(c, re)) / 3
        const cy = (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3, cz = (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3
        let region = null
        if (avg(/^Head$/) > 0.5 && eye && Math.abs(cy - eye[1]) < 0.09 && cz > eye[2] - 0.03) region = 'face'
        else if (avg(/^(hand|thumb|index|middle|ring|pinky)_/) > 0.5) region = 'hands'
        else if (avg(/^lowerarm_/) > 0.5) region = 'forearm'
        if (!region) continue
        const e1 = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]), e2 = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k])
        const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
        const area = Math.hypot(...cr) / 2 * 1e4 // cm²
        const uvA = Math.abs((UV[b * 2] - UV[a * 2]) * (UV[c * 2 + 1] - UV[a * 2 + 1]) - (UV[c * 2] - UV[a * 2]) * (UV[b * 2 + 1] - UV[a * 2 + 1])) / 2 * tw * th
        if (area > 1e-6) out[region].push([Math.sqrt(uvA / area), area])
      }
    }
  }
  const median = (l) => { if (!l.length) return null; l.sort((x, y) => x[0] - y[0]); const tot = l.reduce((s, x) => s + x[1], 0); let acc = 0; for (const [d, a] of l) { acc += a; if (acc >= tot / 2) return +d.toFixed(1) } }
  return Object.fromEntries(Object.entries(out).map(([k, l]) => [k, median(l)]))
}

if (process.argv[1] && process.argv[1].endsWith('texel-density.mjs')) {
  const args = process.argv.slice(2), ji = args.indexOf('--json')
  const files = args.filter((a, i) => a !== '--json' && (ji < 0 || i !== ji + 1))
  const res = {}
  for (const f of files) { res[f.split('/').pop()] = await measure(f); console.log(f.split('/').pop().padEnd(28), JSON.stringify(res[f.split('/').pop()])) }
  if (ji >= 0) fs.writeFileSync(args[ji + 1], JSON.stringify(res, null, 2) + '\n')
}
