// Blighthold's animation file (a copy of tools/forge/trim_anims.mjs with Blighthold's KEEP list):
//   node tools/blight/anims.mjs <character-forge>/assets/animations.glb public/blight/models/anims.glb
// Keep only the animation clips the game plays.
// 45 clips, most of them Elemental Bastions' sword and karate moves that Fogline never uses).
//
//   node tools/forge/trim_anims.mjs public/models/animations.glb public/models/animations.glb
//
// Needs @gltf-transform/core, /extensions, /functions and meshoptimizer (not in the game's package.json;
// install them in a scratch folder and run a copy of this file from there; ES modules ignore NODE_PATH).
// Add a clip to KEEP before the game starts playing it.
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { prune, resample, dedup, meshopt } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

export const KEEP = [
  // Blighthold: sword, block, kick, throw (Phase F)
  'Sword_Idle', 'Sword_Attack', 'Sword_Block', 'Sword_Dash', 'Sword_Heavy_Combo', 'Sword_Regular_A', 'Sword_Regular_A_Rec', 'Sword_Regular_B', 'Sword_Regular_B_Rec', 'Sword_Regular_C', 'Sword_Regular_Combo', 'Kata_FrontKick', 'OverhandThrow',
  'Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop',
  'Jump_Start', 'Jump_Loop', 'Jump_Land',
  'Punch_Cross', 'Melee_Hook',
  'Death01', 'Hit_Chest', 'Hit_Head', 'Hit_Knockback', 'Roll',
  // Realism Stage 10: from UAL2 (tools/blight/add-clips.mjs adds them; not in character-forge's animations.glb)
  'Zombie_Walk_Fwd_Loop', 'Zombie_Idle_Loop', 'Zombie_Scratch', 'LayToIdle',
]

const [src, dst] = process.argv.slice(2)
await MeshoptDecoder.ready
await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
})
const doc = await io.read(src)
const root = doc.getRoot()
const before = root.listAnimations().map((a) => a.getName())
for (const a of root.listAnimations()) if (!KEEP.includes(a.getName())) a.dispose()
// the game plays only rotations, plus the pelvis / root position (character.ts fitClips): drop the other
// position tracks, and scale tracks that never leave 1
let dropped = 0
for (const a of root.listAnimations()) {
  for (const ch of a.listChannels()) {
    const node = ch.getTargetNode(), path = ch.getTargetPath(), out = ch.getSampler()?.getOutput()
    const name = node?.getName() ?? ''
    let drop = path === 'translation' && !/^(pelvis|root)$/.test(name)
    if (path === 'scale' && out) {
      const v = out.getArray() ?? []
      drop = Array.from(v).every((x) => Math.abs(x - 1) < 1e-4)
    }
    if (drop) { ch.getSampler()?.dispose(); ch.dispose(); dropped++ }
  }
}
console.log('dropped tracks:', dropped)
const missing = KEEP.filter((n) => !before.includes(n))
if (missing.length) console.warn('not in the file:', missing.join(', '))
await doc.transform(resample(), prune({ keepLeaves: true }), dedup(), meshopt({ encoder: MeshoptEncoder, level: 'high' }))
await io.write(dst, doc)
console.log(`kept ${root.listAnimations().length} of ${before.length} clips`)
