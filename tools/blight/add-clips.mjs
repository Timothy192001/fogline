// Realism Stage 10: copy clips from another file on the same UAL skeleton (Quaternius "Universal Animation
// Library 2", CC0) into a game animation file, trimmed the same way as trim_anims.mjs / anims.mjs.
//
//   npm --prefix tools/blight install     (once)
//   node tools/blight/add-clips.mjs public/models/animations.glb <UAL2_Standard.glb> public/models/animations.glb
//   node tools/blight/add-clips.mjs public/blight/models/anims.glb <UAL2_Standard.glb> public/blight/models/anims.glb
//
// UAL2 Standard (free): https://opengameart.org/content/universal-animation-library-2 (the zip's
// Unreal-Godot/UAL2_Standard.glb). Channels are matched to the target's bones by name; clips already in the
// target with the same name are replaced. Add a name to ADD before the game plays it.
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { prune, resample, dedup, meshopt } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

export const ADD = ['Zombie_Walk_Fwd_Loop', 'Zombie_Idle_Loop', 'Zombie_Scratch', 'LayToIdle']

const [dstPath, srcPath, outPath] = process.argv.slice(2)
if (!outPath) { console.error('usage: add-clips.mjs <target.glb> <source.glb> <out.glb>'); process.exit(1) }
await MeshoptDecoder.ready
await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
})
const dst = await io.read(dstPath)
const src = await io.read(srcPath)
const root = dst.getRoot()
const buffer = root.listBuffers()[0] ?? dst.createBuffer()
const nodes = new Map(root.listNodes().map((n) => [n.getName(), n]))
const before = root.listAnimations().length

for (const name of ADD) {
  const from = src.getRoot().listAnimations().find((a) => a.getName() === name)
  if (!from) { console.warn('not in the source:', name); continue }
  for (const old of root.listAnimations()) if (old.getName() === name) old.dispose()
  const anim = dst.createAnimation(name)
  let n = 0
  for (const ch of from.listChannels()) {
    const bone = ch.getTargetNode()?.getName() ?? '', path = ch.getTargetPath(), s = ch.getSampler()
    const target = nodes.get(bone)
    if (!target || !s) continue
    // the game plays rotations, plus the pelvis / root position (character.ts fitClips)
    if (path === 'translation' && !/^(pelvis|root)$/.test(bone)) continue
    if (path === 'scale' && Array.from(s.getOutput()?.getArray() ?? []).every((x) => Math.abs(x - 1) < 1e-4)) continue
    if (path === 'weights') continue
    const copy = (acc) => dst.createAccessor().setType(acc.getType()).setArray(acc.getArray().slice()).setBuffer(buffer)
    const sampler = dst.createAnimationSampler().setInput(copy(s.getInput())).setOutput(copy(s.getOutput())).setInterpolation(s.getInterpolation())
    anim.addSampler(sampler).addChannel(dst.createAnimationChannel().setTargetNode(target).setTargetPath(path).setSampler(sampler))
    n++
  }
  console.log(`${name}: ${n} tracks`)
}
// 'medium' = no quantizing: the clips already in the file were quantized once; doing it again would add ~1 degree of error
await dst.transform(resample({ tolerance: 1e-5 }), prune({ keepLeaves: true }), dedup(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }))
await io.write(outPath, dst)
console.log(`clips ${before} -> ${root.listAnimations().length}`)
