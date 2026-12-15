// WW moves: the WW2 rifleman's 14 clips and the WW2 zombies' 8 clips (Mixamo rig, embedded in their glbs) retargeted
// onto the UE / makehuman skeleton every Blighthold and Holdfast body uses (the rest pose of public/models/animations.glb),
// so the other modes move the way Fogline's new characters do. Writes public/models/ww_moves.glb (skeleton + clips, no mesh).
//
//   node tools/ww-moves/bake.mjs            (run again whenever ww2_rifleman.glb or zombie_ww_a.glb is re-exported)
//
// Per frame: each target bone's world rotation = Δ · D · restTgt, where Δ = the source bone's rotation away from its own
// rest (in the target's facing, G) and D turns the target bone's rest direction onto the source bone's rest direction
// (so an A-pose and a T-pose rig still agree). The hips' travel is scaled by hip height. Bones with no Mixamo partner
// (twist, ik, leaf) keep their rest. Rotations only for every bone but the pelvis, as fitClips() plays them.
import * as THREE from 'three'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { resample, dedup, prune } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

await MeshoptDecoder.ready
await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
const FPS = 30
const SOURCES = [
  { file: 'public/models/ww2_rifleman.glb', clips: null },
  { file: 'public/models/zombie_ww_a.glb', clips: null },
]
const OUT = 'public/models/ww_moves.glb'
/** Names the old shared clips already use: baked under WW_ (wwmoves.ts MOVE_CLIPS). */
const RENAME = { Jump_Start: 'WW_Jump_Start', Jump_Land: 'WW_Jump_Land' }

// UE → Mixamo (same table as src/engine/rigmap.ts)
const MAP = { pelvis: 'Hips', spine_01: 'Spine', spine_02: 'Spine1', spine_03: 'Spine2', neck_01: 'Neck', Head: 'Head' }
for (const [s, S] of [['l', 'Left'], ['r', 'Right']]) {
  Object.assign(MAP, { [`clavicle_${s}`]: `${S}Shoulder`, [`upperarm_${s}`]: `${S}Arm`, [`lowerarm_${s}`]: `${S}ForeArm`, [`hand_${s}`]: `${S}Hand`,
    [`thigh_${s}`]: `${S}UpLeg`, [`calf_${s}`]: `${S}Leg`, [`foot_${s}`]: `${S}Foot`, [`ball_${s}`]: `${S}ToeBase` })
  for (const [f, F] of [['index', 'Index'], ['middle', 'Middle'], ['ring', 'Ring'], ['pinky', 'Pinky'], ['thumb', 'Thumb']]) for (const i of [1, 2, 3]) MAP[`${f}_0${i}_${s}`] = `${S}Hand${F}${i}`
}
/** The bone whose rest direction (from this one) lines the two rigs up. */
const AIM = { pelvis: 'spine_01', spine_01: 'spine_02', spine_02: 'spine_03', spine_03: 'neck_01', neck_01: 'Head' }
for (const s of ['l', 'r']) {
  Object.assign(AIM, { [`clavicle_${s}`]: `upperarm_${s}`, [`upperarm_${s}`]: `lowerarm_${s}`, [`lowerarm_${s}`]: `hand_${s}`, [`hand_${s}`]: `middle_01_${s}`,
    [`thigh_${s}`]: `calf_${s}`, [`calf_${s}`]: `foot_${s}`, [`foot_${s}`]: `ball_${s}` })
  for (const f of ['index', 'middle', 'ring', 'pinky', 'thumb']) { AIM[`${f}_01_${s}`] = `${f}_02_${s}`; AIM[`${f}_02_${s}`] = `${f}_03_${s}` }
}

/** A three.js copy of a glTF node tree (rest TRS), by name. */
function build(doc) {
  const by = new Map(), of = new Map()
  const root = new THREE.Object3D()
  const add = (n, parent) => {
    const o = new THREE.Object3D()
    o.name = n.getName()
    o.position.fromArray(n.getTranslation()); o.quaternion.fromArray(n.getRotation()); o.scale.fromArray(n.getScale())
    parent.add(o); by.set(o.name, o); of.set(n, o)
    for (const c of n.listChildren()) add(c, o)
  }
  for (const n of doc.getRoot().listScenes()[0].listChildren()) add(n, root)
  root.updateMatrixWorld(true)
  const rest = new Map()
  for (const [name, o] of by) rest.set(name, { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() })
  return { root, by, of, rest }
}
function resetRest(rig) { for (const [n, o] of rig.by) { const r = rig.rest.get(n); o.position.copy(r.p); o.quaternion.copy(r.q); o.scale.copy(r.s) } }

/** Value of a sampler at time t. */
function sample(s, t, path, out) {
  const inp = s.getInput(), outp = s.getOutput(), n = inp.getCount(), w = path === 'rotation' ? 4 : 3
  const a = [], b = []
  let i = 0
  while (i < n - 1 && inp.getScalar(i + 1) <= t) i++
  outp.getElement(i, a)
  if (i >= n - 1 || s.getInterpolation() === 'STEP' || t <= inp.getScalar(i)) return out.fromArray(a.slice(0, w))
  const t0 = inp.getScalar(i), t1 = inp.getScalar(i + 1)
  outp.getElement(i + 1, b)
  const k = (t - t0) / (t1 - t0)
  if (w === 4) return out.copy(new THREE.Quaternion().fromArray(a)).slerp(new THREE.Quaternion().fromArray(b), k)
  return out.fromArray(a).lerp(new THREE.Vector3().fromArray(b), k)
}

const tgtDoc = await io.read('public/models/animations.glb')
const tgt = build(tgtDoc)
const wpos = (rig, n) => rig.by.get(n).getWorldPosition(new THREE.Vector3())
const wq = (o) => o.getWorldQuaternion(new THREE.Quaternion())
/** Facing frame (right, up, forward) of a rig in rest from its hips and thighs. */
function frame(rig, L, R, hips, head) {
  const right = wpos(rig, R).sub(wpos(rig, L)).normalize()
  const up = wpos(rig, head).sub(wpos(rig, hips)).normalize()
  const fwd = new THREE.Vector3().crossVectors(right, up).normalize()
  up.crossVectors(fwd, right).normalize()
  return new THREE.Matrix4().makeBasis(right, up, fwd)
}
const tgtFrame = frame(tgt, 'thigh_l', 'thigh_r', 'pelvis', 'Head')
const tgtHipH = wpos(tgt, 'pelvis').y - Math.min(wpos(tgt, 'ball_l').y, wpos(tgt, 'foot_l').y)
const tgtRestW = new Map([...tgt.by].map(([n, o]) => [n, wq(o)]))
const tgtPelvisW = wpos(tgt, 'pelvis')

const clipsOut = []
for (const src of SOURCES) {
  const doc = await io.read(src.file)
  const rig = build(doc)
  // G: source world → target world (facing only)
  const srcFrame = frame(rig, 'LeftUpLeg', 'RightUpLeg', 'Hips', 'Head')
  const G = new THREE.Quaternion().setFromRotationMatrix(tgtFrame.clone().multiply(srcFrame.clone().invert()))
  const srcHipH = wpos(rig, 'Hips').y - Math.min(wpos(rig, 'LeftToeBase').y, wpos(rig, 'LeftFoot').y)
  const hipK = tgtHipH / srcHipH
  const srcRestW = new Map([...rig.by].map(([n, o]) => [n, G.clone().multiply(wq(o))]))
  const srcHipsRest = wpos(rig, 'Hips').applyQuaternion(G)
  // D per target bone
  const D = new Map()
  const dirOf = (r, a, b, g) => wpos(r, b).sub(wpos(r, a)).applyQuaternion(g).normalize()
  for (const ue of Object.keys(MAP)) {
    let a = ue
    while (a && !AIM[a]) a = a === 'Head' ? 'neck_01' : a === 'ball_l' ? 'foot_l' : a === 'ball_r' ? 'foot_r' : a.replace(/_03_/, '_02_') !== a ? a.replace(/_03_/, '_02_') : null
    if (!a || !tgt.by.has(ue)) continue
    const dt = dirOf(tgt, a, AIM[a], new THREE.Quaternion())
    const ds = dirOf(rig, MAP[a], MAP[AIM[a]], G)
    D.set(ue, new THREE.Quaternion().setFromUnitVectors(dt, ds))
  }
  for (const anim of doc.getRoot().listAnimations()) {
    let dur = 0
    for (const s of anim.listSamplers()) dur = Math.max(dur, s.getInput().getMax([])[0])
    const frames = Math.max(2, Math.round(dur * FPS) + 1)
    const times = new Float32Array(frames)
    const rot = new Map(Object.keys(MAP).filter((n) => tgt.by.has(n)).map((n) => [n, new Float32Array(frames * 4)]))
    const pel = new Float32Array(frames * 3)
    const v = new THREE.Vector3(), q = new THREE.Quaternion()
    for (let f = 0; f < frames; f++) {
      const t = Math.min(dur, f / FPS)
      times[f] = t
      resetRest(rig)
      for (const ch of anim.listChannels()) {
        const o = rig.of.get(ch.getTargetNode()); const p = ch.getTargetPath()
        if (!o) continue
        if (p === 'rotation') sample(ch.getSampler(), t, p, o.quaternion)
        else if (p === 'translation') sample(ch.getSampler(), t, p, o.position)
      }
      rig.root.updateMatrixWorld(true)
      resetRest(tgt)
      // parents first: walk the target tree
      const visit = (o) => {
        const ue = o.name
        if (rot.has(ue) && D.has(ue)) {
          const mx = MAP[ue]
          const delta = G.clone().multiply(wq(rig.by.get(mx))).multiply(srcRestW.get(mx).clone().invert())
          const want = delta.multiply(D.get(ue)).multiply(tgtRestW.get(ue))
          const pw = wq(o.parent)
          o.quaternion.copy(pw.invert().multiply(want))
          if (ue === 'pelvis') {
            const sp = wpos(rig, 'Hips').applyQuaternion(G).sub(srcHipsRest).multiplyScalar(hipK)
            const world = tgtPelvisW.clone().add(sp)
            o.position.copy(o.parent.worldToLocal(world))
          }
          o.updateMatrixWorld(true)
        } else o.updateMatrixWorld(true)
        for (const c of o.children) visit(c)
      }
      for (const c of tgt.root.children) visit(c)
      for (const [n, arr] of rot) {
        const o = tgt.by.get(n); q.copy(o.quaternion)
        if (f > 0) { const pq = new THREE.Quaternion().fromArray(arr, (f - 1) * 4); if (pq.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w) }
        q.toArray(arr, f * 4)
        if (n === 'pelvis') o.position.toArray(pel, f * 3)
      }
    }
    clipsOut.push({ name: RENAME[anim.getName()] ?? anim.getName(), times, rot, pel, dur })
    console.log(`${src.file.split('/').pop()}: ${anim.getName()} ${dur.toFixed(2)} s, ${frames} frames`)
  }
}

// write: the target skeleton with the new clips only
for (const a of tgtDoc.getRoot().listAnimations()) a.dispose()
const buf = tgtDoc.getRoot().listBuffers()[0]
const nodeBy = new Map(tgtDoc.getRoot().listNodes().map((n) => [n.getName(), n]))
for (const c of clipsOut) {
  const anim = tgtDoc.createAnimation(c.name)
  const input = tgtDoc.createAccessor().setType('SCALAR').setArray(c.times).setBuffer(buf)
  const add = (node, path, arr, type) => {
    const s = tgtDoc.createAnimationSampler().setInput(input).setOutput(tgtDoc.createAccessor().setType(type).setArray(arr).setBuffer(buf)).setInterpolation('LINEAR')
    anim.addSampler(s).addChannel(tgtDoc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(s))
  }
  for (const [n, arr] of c.rot) add(nodeBy.get(n), 'rotation', arr, 'VEC4')
  add(nodeBy.get('pelvis'), 'translation', c.pel, 'VEC3')
}
await tgtDoc.transform(resample({ tolerance: 1e-4 }), dedup(), prune({ keepLeaves: true }))
tgtDoc.createExtension(ALL_EXTENSIONS.find((E) => E.EXTENSION_NAME === 'EXT_meshopt_compression')).setRequired(true).setEncoderOptions({ method: 'quantize' })
await io.write(OUT, tgtDoc)
const { statSync } = await import('node:fs')
console.log(`wrote ${OUT}: ${clipsOut.length} clips, ${(statSync(OUT).size / 1024).toFixed(0)} KB`)
