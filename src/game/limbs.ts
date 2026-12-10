// Body parts for hit detection and dismemberment, all on the one skeleton.
//
// How a limb comes off: the limb's first bone is shrunk to nothing, so everything it carries (the
// forearm and hand, say) folds into the joint, and a stump cap (torn flesh with a bone end) that was
// waiting hidden at that joint is shown. The loose limb that flies away is made by gore.ts.
// This needs no separate meshes per part, so it costs nothing until a limb is actually lost.
import * as THREE from 'three'
import type { Character } from '../engine/character.ts'

export type PartId =
  | 'head' | 'torso' | 'pelvis'
  | 'upperarm_l' | 'forearm_l' | 'upperarm_r' | 'forearm_r'
  | 'thigh_l' | 'shin_l' | 'thigh_r' | 'shin_r'

export interface PartDef {
  id: PartId
  /** Bone where the part starts and the bone where it ends (for its hit capsule). */
  from: string
  to: string
  /** Capsule radius (m). */
  r: number
  /** Stump size at the cut (m). */
  cap?: number
  /** Can it come off, and which bone is shrunk when it does (the part and everything below it). */
  sever?: string
  /** Parts lost along with this one (a lost upper arm takes the forearm). */
  takes?: PartId[]
}

export const PARTS: PartDef[] = [
  { id: 'head', from: 'neck_01', to: 'Head', r: 0.115, cap: 0.055, sever: 'neck_01' },
  { id: 'torso', from: 'spine_01', to: 'neck_01', r: 0.17 },
  { id: 'pelvis', from: 'pelvis', to: 'spine_01', r: 0.16 },
  { id: 'upperarm_l', from: 'upperarm_l', to: 'lowerarm_l', r: 0.06, cap: 0.05, sever: 'upperarm_l', takes: ['forearm_l'] },
  { id: 'forearm_l', from: 'lowerarm_l', to: 'hand_l', r: 0.05, cap: 0.038, sever: 'lowerarm_l' },
  { id: 'upperarm_r', from: 'upperarm_r', to: 'lowerarm_r', r: 0.06, cap: 0.05, sever: 'upperarm_r', takes: ['forearm_r'] },
  { id: 'forearm_r', from: 'lowerarm_r', to: 'hand_r', r: 0.05, cap: 0.038, sever: 'lowerarm_r' },
  { id: 'thigh_l', from: 'thigh_l', to: 'calf_l', r: 0.085, cap: 0.072, sever: 'thigh_l', takes: ['shin_l'] },
  { id: 'shin_l', from: 'calf_l', to: 'foot_l', r: 0.06, cap: 0.048, sever: 'calf_l' },
  { id: 'thigh_r', from: 'thigh_r', to: 'calf_r', r: 0.085, cap: 0.072, sever: 'thigh_r', takes: ['shin_r'] },
  { id: 'shin_r', from: 'calf_r', to: 'foot_r', r: 0.06, cap: 0.048, sever: 'calf_r' },
]
export const PART = Object.fromEntries(PARTS.map((p) => [p.id, p])) as Record<PartId, PartDef>

const TINY = 1e-4

let capGeo: { flesh: THREE.BufferGeometry; bone: THREE.BufferGeometry; rim: THREE.BufferGeometry } | null = null
let capMats: { flesh: THREE.Material; bone: THREE.Material; rim: THREE.Material } | null = null

export function capParts() {
  if (!capGeo) {
    // unit-size pieces, scaled per joint: a ragged flesh disc, a darker torn rim, and a bone end
    // a low, lumpy dome of torn flesh facing +y (along the lost bone)
    const flesh = new THREE.SphereGeometry(1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2)
    const pos = flesh.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) {
      const k = 0.85 + Math.random() * 0.25
      pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * (0.35 + Math.random() * 0.2), pos.getZ(i) * k)
    }
    flesh.computeVertexNormals()
    const rim = new THREE.CylinderGeometry(1.02, 0.95, 0.35, 14, 1, true)
    rim.translate(0, -0.12, 0)
    const bone = new THREE.CylinderGeometry(0.28, 0.32, 0.6, 8)
    bone.translate(0, 0.22, 0)
    capGeo = { flesh, bone, rim }
  }
  if (!capMats) {
    capMats = {
      flesh: new THREE.MeshStandardMaterial({ color: 0x5a0b0a, roughness: 0.35, metalness: 0, emissive: 0x120000 }),
      rim: new THREE.MeshStandardMaterial({ color: 0x2b0806, roughness: 0.8, side: THREE.DoubleSide }),
      bone: new THREE.MeshStandardMaterial({ color: 0xd8cfb8, roughness: 0.5 }),
    }
  }
  return { g: capGeo, m: capMats }
}

/**
 * The loose piece of a part, cut out of the character's own meshes (so a lost arm keeps its sleeve,
 * skin and hand): one geometry per source mesh, in the frame of the cut joint (origin at the joint,
 * axes of the joint's bone, metres). Built once per model and part (pooled zombies share geometry),
 * in the bind pose, when the character's limbs are prepared.
 */
export interface Piece {
  parts: { geo: THREE.BufferGeometry; src: THREE.SkinnedMesh }[]
  /** Unit direction from the joint along the part (joint frame), and the part's length (m). */
  axis: THREE.Vector3
  len: number
}

const pieceCache = new Map<string, { geo: THREE.BufferGeometry; srcIndex: number }[]>()

function cutPiece(c: Character, def: PartDef, joint: THREE.Bone, tip: THREE.Bone): Piece {
  // the joint's frame without scale: world -> joint
  const jp = new THREE.Vector3(), jq = new THREE.Quaternion(), js = new THREE.Vector3()
  joint.matrixWorld.decompose(jp, jq, js)
  const toJoint = new THREE.Matrix4().compose(jp, jq, new THREE.Vector3(1, 1, 1)).invert()
  const axis = tip.getWorldPosition(new THREE.Vector3()).applyMatrix4(toJoint)
  const len = axis.length()
  axis.normalize()
  const meshes = c.detail.high.filter((m) => !m.userData.hidden)
  const key = meshes.map((m) => m.geometry.uuid).join(',') + '|' + def.id
  let built = pieceCache.get(key)
  if (!built) {
    built = []
    const set = new Set<THREE.Object3D>()
    joint.traverse((o) => { if ((o as THREE.Bone).isBone) set.add(o) })
    const v = new THREE.Vector3()
    meshes.forEach((m, srcIndex) => {
      const g = m.geometry
      const pos = g.getAttribute('position'), uv = g.getAttribute('uv')
      const si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight')
      if (!si || !sw) return
      const inside = new Uint8Array(pos.count)
      const bones = m.skeleton.bones.map((b) => set.has(b))
      for (let i = 0; i < pos.count; i++) {
        let w = 0
        for (let k = 0; k < 4; k++) if (bones[si.getComponent(i, k)]) w += sw.getComponent(i, k)
        inside[i] = w >= 0.5 ? 1 : 0
      }
      const idx = g.index ? (g.index.array as ArrayLike<number>) : Array.from({ length: pos.count }, (_, i) => i)
      const remap = new Map<number, number>()
      const outIdx: number[] = []
      for (let t = 0; t + 2 < idx.length; t += 3) {
        const a = idx[t], b = idx[t + 1], cc = idx[t + 2]
        if (!inside[a] || !inside[b] || !inside[cc]) continue
        for (const q of [a, b, cc]) {
          if (!remap.has(q)) remap.set(q, remap.size)
          outIdx.push(remap.get(q)!)
        }
      }
      if (!outIdx.length) return
      const P = new Float32Array(remap.size * 3), U = uv ? new Float32Array(remap.size * 2) : null
      m.updateMatrixWorld(true)
      for (const [src, dst] of remap) {
        v.fromBufferAttribute(pos, src)
        m.applyBoneTransform(src, v)
        v.applyMatrix4(m.matrixWorld).applyMatrix4(toJoint)
        P.set([v.x, v.y, v.z], dst * 3)
        if (U && uv) U.set([uv.getX(src), uv.getY(src)], dst * 2)
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(P, 3))
      if (U) geo.setAttribute('uv', new THREE.BufferAttribute(U, 2))
      geo.setIndex(outIdx)
      geo.computeVertexNormals()
      geo.computeBoundingSphere()
      built!.push({ geo, srcIndex })
    })
    pieceCache.set(key, built)
  }
  return { parts: built.map((b) => ({ geo: b.geo, src: meshes[b.srcIndex] })), axis, len }
}

export interface Limbs {
  /** Parts already lost. */
  lost: Set<PartId>
  /** Stump caps by the part they belong to (hidden until it's lost). */
  caps: Map<PartId, THREE.Object3D>
}

/** Make the hidden stump caps for a character (call once after loading, in the bind pose). */
export function prepareLimbs(c: Character): Limbs {
  const caps = new Map<PartId, THREE.Object3D>()
  c.model.updateMatrixWorld(true)
  const { g, m } = capParts()
  const a = new THREE.Vector3(), b = new THREE.Vector3()
  for (const p of PARTS) {
    if (!p.sever) continue
    const cut = c.bones.get(p.sever)
    const parent = cut?.parent as THREE.Bone | undefined
    const child = c.bones.get(p.to)
    if (!cut || !parent || !child) continue
    // the cap sits at the cut joint, facing outward along the lost part
    cut.getWorldPosition(a)
    child.getWorldPosition(b)
    const dir = b.clone().sub(a).normalize()
    const cap = new THREE.Group()
    cap.add(new THREE.Mesh(g.flesh, m.flesh), new THREE.Mesh(g.rim, m.rim), new THREE.Mesh(g.bone, m.bone))
    const rad = p.cap ?? p.r * 0.8
    cap.scale.setScalar(rad)
    cap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)
    cap.position.copy(a).addScaledVector(dir, rad * 0.15)
    cap.visible = false
    cap.traverse((o) => { o.castShadow = false })
    // the loose piece that flies off when this part is lost (gore.ts reads it from the cap)
    cap.userData.piece = cutPiece(c, p, cut, child)
    cap.userData.part = p.id
    cap.userData.bone = cut
    c.root.add(cap)
    cap.position.copy(c.root.worldToLocal(cap.position.clone()))
    parent.attach(cap)
    caps.set(p.id, cap)
  }
  return { lost: new Set(), caps }
}

/** Remove a part (and whatever it takes with it). Returns the parts newly lost. */
export function sever(c: Character, limbs: Limbs, id: PartId): PartId[] {
  const def = PART[id]
  if (!def.sever || limbs.lost.has(id)) return []
  const out: PartId[] = [id, ...(def.takes ?? []).filter((t) => !limbs.lost.has(t))]
  for (const p of out) limbs.lost.add(p)
  const bone = c.bones.get(def.sever)
  if (bone) {
    bone.scale.setScalar(TINY)
    bone.userData.severed = true
  }
  // show this cap; a cap further down the same limb (forearm's, when the upper arm goes) stays hidden
  for (const p of out) limbs.caps.get(p)!.visible = p === id
  return out
}

/** Undo every cut (for pooled zombies being reused). */
export function restoreLimbs(c: Character, limbs: Limbs): void {
  for (const p of limbs.lost) {
    const b = c.bones.get(PART[p].sever!)
    if (b) { b.scale.setScalar(1); b.userData.severed = false }
    limbs.caps.get(p)!.visible = false
  }
  limbs.lost.clear()
  // wound marks gore.ts stuck on this body go back to its pool (unless already moved to another body)
  const wounds = c.root.userData.wounds as THREE.Object3D[] | undefined
  if (wounds) {
    for (const w of wounds) if (w.userData.owner === c.root) { w.visible = false; w.userData.owner = null }
    wounds.length = 0
  }
}

/** Keep severed bones shrunk after the animation mixer runs (it may write scale). */
export function holdSevered(c: Character, limbs: Limbs): void {
  for (const p of limbs.lost) {
    const b = c.bones.get(PART[p].sever!)
    if (b) b.scale.setScalar(TINY)
  }
}
