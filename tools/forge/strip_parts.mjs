// Drop parts (by material name) from a character's simpler versions: eyes and brows are a few pixels at the
// distances the .lod / .far files are drawn, and each part is a draw call per man.
//   node tools/forge/strip_parts.mjs in.glb out.glb fire_eyes,fire_brows
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { prune } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

const [inp, out, list] = process.argv.slice(2)
await MeshoptDecoder.ready; await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
const doc = await io.read(inp)
const drop = list.split(',')
let n = 0
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
  if (!drop.includes(p.getMaterial()?.getName() ?? '')) continue
  m.removePrimitive(p); p.dispose(); n++
}
await doc.transform(prune())
await io.write(out, doc)
console.log('strip:', n, 'parts dropped ->', out)
