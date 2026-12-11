// Pack a Blighthold model: weld, make the simplified levels, quantize and meshopt-compress each.
//   node tools/blight/pack-glb.mjs <in.glb> <out-name>   -> public/blight/models/<out-name>{,.lod,.far}.glb
//   node tools/blight/pack-glb.mjs --barrel              -> the test prop (a coopered barrel made here, CC0/original)
// Levels: full, .lod (LOD_RATIOS[0] of the triangles), .far (LOD_RATIOS[1]); simplification keeps UV seams and
// skin weights. Every file gets EXT_meshopt_compression (+ KHR_mesh_quantization); the game loads them through
// GLTFLoader with MeshoptDecoder (src/engine/character.ts, src/blight/props.ts). `npm run size` fails on a
// Blighthold GLB without meshopt, and checks triangles against tools/blight/budget.json.
// Needs: npm --prefix tools/blight install
import fs from 'node:fs'
import path from 'node:path'
import { Document, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { weld, simplify, meshopt, prune, dedup } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'

// ---- tuning ----
export const LOD_RATIOS = [0.25, 0.08] // .lod and .far as a share of the full model's triangles
const SIMPLIFY_ERROR = [0.01, 0.04] // most a level may move the surface (share of the model's size)
// ----------------

const HERE = path.dirname(new URL(import.meta.url).pathname)
const OUT = path.join(HERE, '../../public/blight/models')
await MeshoptEncoder.ready
await MeshoptSimplifier.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptEncoder })

/** A coopered barrel: bulging staves, two lids, three iron hoops. Two materials: prop_wood, prop_iron. */
function barrelDoc() {
  const doc = new Document()
  const buf = doc.createBuffer()
  const scene = doc.createScene('barrel')
  const H = 0.9, R0 = 0.32, R1 = 0.37, SEG = 36, RINGS = 14
  const radius = (y) => R0 + (R1 - R0) * Math.sin(Math.PI * y / H)
  const build = (name, mat, fn) => {
    const pos = [], nrm = [], uv = [], idx = []
    fn(pos, nrm, uv, idx)
    const prim = doc.createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(buf))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(nrm)).setBuffer(buf))
      .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(uv)).setBuffer(buf))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(idx)).setBuffer(buf))
      .setMaterial(mat)
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)))
  }
  const wood = doc.createMaterial('prop_wood').setBaseColorFactor([0.42, 0.3, 0.2, 1]).setRoughnessFactor(0.85)
  const iron = doc.createMaterial('prop_iron').setBaseColorFactor([0.11, 0.105, 0.1, 1]).setRoughnessFactor(0.55).setMetallicFactor(0.85)
  // side: rings x segments, each stave its own UV column (u runs once around), staves ripple slightly
  build('barrel_body', wood, (pos, nrm, uv, idx) => {
    for (let r = 0; r <= RINGS; r++) {
      const y = H * r / RINGS, rad = radius(y), slope = (R1 - R0) * Math.PI / H * Math.cos(Math.PI * y / H)
      for (let s = 0; s <= SEG; s++) {
        const a = 2 * Math.PI * s / SEG, stave = 1 - 0.012 * Math.cos(a * 18) // shallow grooves between staves
        const x = Math.sin(a) * rad * stave, z = Math.cos(a) * rad * stave
        pos.push(x, y, z)
        const n = [Math.sin(a), -slope, Math.cos(a)], l = Math.hypot(...n)
        nrm.push(n[0] / l, n[1] / l, n[2] / l)
        uv.push(2 * s / SEG, y / H)
      }
    }
    for (let r = 0; r < RINGS; r++) for (let s = 0; s < SEG; s++) {
      const a = r * (SEG + 1) + s, b = a + SEG + 1
      idx.push(a, a + 1, b, b, a + 1, b + 1)
    }
    // lids, set a little inside the rim
    for (const [y, up] of [[0.03, -1], [H - 0.03, 1]]) {
      const c = pos.length / 3
      pos.push(0, y, 0); nrm.push(0, up, 0); uv.push(0.5, 0.5)
      for (let s = 0; s <= SEG; s++) {
        const a = 2 * Math.PI * s / SEG, rad = radius(y) * 0.985
        pos.push(Math.sin(a) * rad, y, Math.cos(a) * rad); nrm.push(0, up, 0); uv.push(0.5 + Math.sin(a) * 0.5, 0.5 + Math.cos(a) * 0.5)
      }
      for (let s = 0; s < SEG; s++) up > 0 ? idx.push(c, c + 1 + s, c + 2 + s) : idx.push(c, c + 2 + s, c + 1 + s)
    }
  })
  // hoops: short flat bands standing just proud of the staves
  build('barrel_hoops', iron, (pos, nrm, uv, idx) => {
    for (const y0 of [0.08, H / 2 - 0.05, H - 0.14]) {
      const base = pos.length / 3
      for (const y of [y0, y0 + 0.06]) for (let s = 0; s <= SEG; s++) {
        const a = 2 * Math.PI * s / SEG, rad = radius(y) + 0.008
        pos.push(Math.sin(a) * rad, y, Math.cos(a) * rad); nrm.push(Math.sin(a), 0, Math.cos(a)); uv.push(s / SEG, y)
      }
      for (let s = 0; s < SEG; s++) { const a = base + s, b = a + SEG + 1; idx.push(a, a + 1, b, b, a + 1, b + 1) }
    }
  })
  return doc
}

function tris(doc) {
  let n = 0
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) n += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3
  return n
}

async function pack(make, name) {
  fs.mkdirSync(OUT, { recursive: true })
  const full = await make()
  await full.transform(dedup(), weld())
  const n = tris(full)
  for (const [suffix, ratio, error] of [['', 1, 0], ['.lod', LOD_RATIOS[0], SIMPLIFY_ERROR[0]], ['.far', LOD_RATIOS[1], SIMPLIFY_ERROR[1]]]) {
    const doc = await make()
    await doc.transform(dedup(), weld())
    if (ratio < 1) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error, lockBorder: false }))
    await doc.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }))
    const file = path.join(OUT, `${name}${suffix}.glb`)
    await io.write(file, doc)
    console.log(`${name}${suffix}.glb  ${tris(doc)} tris (${Math.round(100 * tris(doc) / n)}%)  ${(fs.statSync(file).size / 1024).toFixed(1)} KB`)
  }
}

const [a, b] = process.argv.slice(2)
if (a === '--barrel') await pack(async () => barrelDoc(), 'prop_barrel')
else if (a && b) await pack(() => io.read(a), b)
else { console.error('usage: pack-glb.mjs <in.glb> <name> | --barrel'); process.exit(1) }
