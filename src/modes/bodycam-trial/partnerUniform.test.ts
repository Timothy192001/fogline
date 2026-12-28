import assert from 'node:assert/strict'
import fs from 'node:fs'
import { PARTNER_MODEL, dutyTint } from './partnerUniform.ts'

// Read the names out of the real files, so a rebuilt model can't lose its dye.
const meta = JSON.parse(fs.readFileSync('public/' + PARTNER_MODEL, 'utf8'))
assert.equal(meta.kind, 'soldier') // someone living

interface Gltf {
  meshes: { name: string; primitives: { material: number }[] }[]
  materials: { name: string }[]
}
for (const file of [meta.model, meta.lod, meta.far]) {
  // The JSON chunk is plain text between the header and the binary chunk.
  const text = fs.readFileSync('public/models/' + file, 'utf8')
  const gltf: Gltf = JSON.parse(text.slice(text.indexOf('{"'), text.lastIndexOf('}', text.indexOf('BIN\0')) + 1))
  // As GLTFLoader names them: the first part plain, the rest numbered.
  const tints = gltf.meshes.flatMap(({ name, primitives }) =>
    primitives.map(({ material }, i) => dutyTint(i ? `${name}_${i}` : name, gltf.materials[material].name)))
  assert.equal(tints.length, 3, file)
  const [cloth, skin, pouches] = tints
  assert.equal(skin, null, file)
  if (!cloth || !pouches) throw new Error(`${file} has undyed cloth`)
  assert.ok(pouches.every((v, k) => v > 0 && v < cloth[k]), file) // the kit stands out from the shirt
}

// The simpler levels get a suffix when they load.
assert.deepEqual(dutyTint('body_2_lod', 'mh_outfit'), dutyTint('body_2', 'mh_outfit'))
assert.deepEqual(dutyTint('body_far', 'mh_outfit'), dutyTint('body', 'mh_outfit'))
console.log('partner uniform: ok')
