// Blighthold: give every accessor its own tightly packed buffer view, so the forge's meshopt compressor
// (tools/forge/pack.mjs compress) can encode it. gltf-transform writes all vertex attributes of a file into one
// shared view, which pack.mjs leaves uncompressed (found in Step 32: the 2k / 4k sets carried raw geometry).
// Images keep their views; everything else is copied as is.   node tools/blight/split-views.mjs in.glb out.glb
import fs from 'node:fs'

const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 }
const CS = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }

export function readGlb(buf) {
  const jlen = buf.readUInt32LE(12)
  const json = JSON.parse(buf.subarray(20, 20 + jlen).toString('utf8'))
  const off = 20 + jlen
  const bin = off < buf.length ? buf.subarray(off + 8, off + 8 + buf.readUInt32LE(off)) : Buffer.alloc(0)
  return { json, bin }
}

export function writeGlb(json, bin) {
  let js = Buffer.from(JSON.stringify(json), 'utf8')
  if (js.length % 4) js = Buffer.concat([js, Buffer.alloc(4 - (js.length % 4), 0x20)])
  if (bin.length % 4) bin = Buffer.concat([bin, Buffer.alloc(4 - (bin.length % 4))])
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8)
  const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4)
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4)
  return Buffer.concat([head, jh, js, bh, bin])
}

export function splitViews(json, bin) {
  if ((json.buffers ?? []).length > 1 || json.extensionsUsed?.includes('EXT_meshopt_compression')) throw new Error('already compressed or multi-buffer: split before compressing')
  const chunks = []; let size = 0
  const put = (b) => { const pad = (4 - (size % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); size += pad } const o = size; chunks.push(b); size += b.length; return o }
  const views = []
  const indexAcc = new Set()
  for (const m of json.meshes ?? []) for (const p of m.primitives) if (p.indices !== undefined) indexAcc.add(p.indices)
  const vertexAcc = new Set()
  for (const m of json.meshes ?? []) for (const p of m.primitives) {
    for (const a of Object.values(p.attributes)) vertexAcc.add(a)
    for (const t of p.targets ?? []) for (const a of Object.values(t)) vertexAcc.add(a)
  }
  // images (and anything not read through an accessor) keep their bytes in a view of their own
  const remap = new Map()
  const keepView = (vi) => {
    if (remap.has(vi)) return remap.get(vi)
    const v = json.bufferViews[vi]
    const b = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)
    const nv = { ...v, buffer: 0, byteOffset: put(Buffer.from(b)) }
    views.push(nv); remap.set(vi, views.length - 1); return views.length - 1
  }
  for (const im of json.images ?? []) if (im.bufferView !== undefined) im.bufferView = keepView(im.bufferView)
  json.accessors?.forEach((a, i) => {
    if (a.bufferView === undefined) return
    const v = json.bufferViews[a.bufferView]
    const el = NC[a.type] * CS[a.componentType]
    const stride = v.byteStride ?? el
    const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
    // vertex attributes step in multiples of 4 bytes (glTF's rule, and what the meshopt codec needs): pad 3-byte normals
    const step = vertexAcc.has(i) && el % 4 ? el + 4 - (el % 4) : el
    const out = Buffer.alloc(step * a.count)
    for (let k = 0; k < a.count; k++) bin.copy(out, k * step, start + k * stride, start + k * stride + el)
    const nv = { buffer: 0, byteOffset: put(out), byteLength: out.length }
    if (step !== el) nv.byteStride = step
    if (indexAcc.has(i)) nv.target = 34963
    else if (vertexAcc.has(i)) nv.target = 34962
    views.push(nv)
    a.bufferView = views.length - 1
    delete a.byteOffset
  })
  json.bufferViews = views
  const nb = Buffer.concat(chunks)
  json.buffers = [{ byteLength: nb.length }]
  return { json, bin: nb }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [inp, out] = process.argv.slice(2)
  if (!inp || !out) { console.log('usage: split-views.mjs in.glb out.glb'); process.exit(1) }
  const { json, bin } = splitViews(...Object.values(readGlb(fs.readFileSync(inp))))
  fs.writeFileSync(out, writeGlb(json, bin))
}
