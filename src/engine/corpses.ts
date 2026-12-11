// Dead men for the battlefield: the real soldier and zombie models (their simplest detail level), posed once
// into a lying pose, and their skinned vertices baked into plain static geometry. No skeleton, no mixer:
// they cost what any static mesh costs, and many can be merged per material.
// Characters chat file. Used by the Sound chat's field.ts (no-man's-land).
import * as THREE from 'three'
import { loadCharacter, type Character } from './character.ts'
import { Body } from './body.ts'
import { dress } from '../game/gear.ts'
import { poseHands, type HandShape } from './hands.ts'

export type CorpsePose = 'back' | 'face' | 'curled' | 'reach' | 'hung'
export const CORPSE_POSES: CorpsePose[] = ['back', 'face', 'curled', 'reach', 'hung']

export interface CorpsePart { geo: THREE.BufferGeometry; mat: THREE.Material }
/**
 * One baked body. Lying along z with the head toward -z, the lowest point at y = 0, centred on x/z = 0
 * ('hung' stands on its feet, folded over at the hips toward -z, as if over a wire). Parts that share a
 * model share their materials, so a field of them merges into a few draw calls.
 */
export interface Corpse { id: string; pose: CorpsePose; parts: CorpsePart[]; tris: number }

const MODELS = ['soldier_1', 'soldier_2', 'soldier_3', 'soldier_4', 'soldier_5', 'soldier_6', 'zombie_thin', 'zombie_heavy']

/**
 * Bake dead bodies. models: ids from public/models (default: the six soldiers and two zombies); poses: how
 * many and which per model (default: two each, taken in turn so the set mixes them). About 4,400 triangles a
 * soldier (3,000 a thin zombie): 14 of them is about 60k, so place what the budget allows.
 */
export async function bakeCorpses(opts: { models?: string[]; perModel?: number; poses?: CorpsePose[]; base?: string } = {}): Promise<Corpse[]> {
  const models = opts.models ?? MODELS
  const poses = opts.poses ?? CORPSE_POSES
  const per = opts.perModel ?? 2
  const base = opts.base ?? 'models/'
  const out: Corpse[] = []
  let k = 0
  for (const id of models) {
    const c = await loadFar(`${base}${id}.json`)
    if (!c) continue
    for (let i = 0; i < per; i++) {
      const pose = poses[k++ % poses.length]
      out.push(bakeOne(c, id, pose))
    }
  }
  return out
}

/** The character with its far meshes loaded (they arrive a moment after the full one). */
async function loadFar(url: string): Promise<Character | null> {
  const c = await loadCharacter(url, { lod: true }).catch(() => null)
  if (!c) return null
  for (let t = 0; t < 100 && !c.detail.far.length; t++) await new Promise((r) => setTimeout(r, 50))
  if (c.meta.gear?.helmet || c.meta.gear?.cap) dress(c, c.meta.gear)
  return c
}

/** Gear materials shared by name across all the bodies (so helmets merge into one draw call). */
const gearMats = new Map<string, THREE.Material>()
const _v = new THREE.Vector3()

function bakeOne(c: Character, id: string, pose: CorpsePose): Corpse {
  const b = new Body(c)
  // back to the bind pose (a T-pose standing, facing +z), then pose it
  b.mixer.stopAllAction()
  c.model.traverse((o) => { if ((o as THREE.Bone).isBone) { const r = o.userData.rest as THREE.Quaternion | undefined; if (r) o.quaternion.copy(r); else o.userData.rest = o.quaternion.clone() } })
  c.root.position.set(0, 0, 0); c.root.quaternion.identity()
  c.root.updateMatrixWorld(true)
  POSES[pose](b, hash(id + pose))
  c.root.updateMatrixWorld(true)

  // lay it down
  const lay = new THREE.Matrix4()
  const rx = new THREE.Matrix4().makeRotationX(-Math.PI / 2) // standing -> on its back, head toward -z
  if (pose === 'back') lay.copy(rx)
  else if (pose === 'face' || pose === 'reach') lay.makeRotationZ(Math.PI).multiply(rx)
  else if (pose === 'curled') lay.makeRotationZ(Math.PI / 2).multiply(rx)
  else lay.makeRotationY(Math.PI) // hung: stays up, folded toward -z

  const meshes = (c.detail.far.length ? c.detail.far : c.detail.high).filter((m) => !/eyes|brows|lashes/.test((m.material as THREE.Material).name) && !m.userData.hidden)
  const parts: CorpsePart[] = []
  for (const m of meshes) parts.push({ geo: bakeSkinned(m, lay), mat: m.material as THREE.Material })
  // a helmet or cap (gear.ts) rides on the head bone
  c.root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh || (m as THREE.SkinnedMesh).isSkinnedMesh) return
    const g = m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(lay, m.matrixWorld))
    const mat = m.material as THREE.Material
    const key = mat.name || mat.uuid
    if (!gearMats.has(key)) gearMats.set(key, mat)
    parts.push({ geo: g, mat: gearMats.get(key)! })
  })

  // head toward -z, lowest point on y = 0, centred
  const head = c.bones.get('Head')!.getWorldPosition(new THREE.Vector3()).applyMatrix4(lay)
  const feet = c.bones.get('foot_l')!.getWorldPosition(new THREE.Vector3()).add(c.bones.get('foot_r')!.getWorldPosition(_v)).multiplyScalar(0.5).applyMatrix4(lay)
  const fix = new THREE.Matrix4()
  if (head.z > feet.z) fix.makeRotationY(Math.PI)
  const box = new THREE.Box3()
  for (const p of parts) { p.geo.applyMatrix4(fix); p.geo.computeBoundingBox(); box.union(p.geo.boundingBox!) }
  const shift = new THREE.Matrix4().makeTranslation(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2)
  let tris = 0
  for (const p of parts) {
    p.geo.applyMatrix4(shift)
    p.geo.computeBoundingBox(); p.geo.computeBoundingSphere()
    tris += (p.geo.index ? p.geo.index.count : p.geo.getAttribute('position').count) / 3
  }
  return { id, pose, parts, tris }
}

/** The skinned mesh's vertices where the bones have them now, as plain geometry (position, uv, index, normals). */
function bakeSkinned(m: THREE.SkinnedMesh, after: THREE.Matrix4): THREE.BufferGeometry {
  const src = m.geometry
  const pos = src.getAttribute('position')
  const n = pos.count
  const P = new Float32Array(n * 3)
  const toWorld = new THREE.Matrix4().multiplyMatrices(after, m.matrixWorld)
  for (let i = 0; i < n; i++) {
    _v.fromBufferAttribute(pos, i)
    m.applyBoneTransform(i, _v)
    _v.applyMatrix4(toWorld)
    P[i * 3] = _v.x; P[i * 3 + 1] = _v.y; P[i * 3 + 2] = _v.z
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(P, 3))
  const uv = src.getAttribute('uv')
  if (uv) {
    const U = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) { U[i * 2] = uv.getX(i); U[i * 2 + 1] = uv.getY(i) }
    g.setAttribute('uv', new THREE.BufferAttribute(U, 2))
  }
  if (src.index) g.setIndex(Array.from(src.index.array))
  g.computeVertexNormals()
  return g
}

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return ((h >>> 0) % 1000) / 1000
}

// ------------------------------------------------------------------ the poses
// In the standing frame: the body faces +z (F), up is +y (U), its left is +x. `side` +1 left, -1 right.
const F = new THREE.Vector3(0, 0, 1), U = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0)
const dir = (f: number, u: number, x: number) => new THREE.Vector3().addScaledVector(F, f).addScaledVector(U, u).addScaledVector(X, x).normalize()

function arm(b: Body, s: 'l' | 'r', upper: THREE.Vector3, lower: THREE.Vector3): void {
  b.aim(`upperarm_${s}`, `lowerarm_${s}`, upper)
  b.aim(`lowerarm_${s}`, `hand_${s}`, lower)
}
function leg(b: Body, s: 'l' | 'r', thigh: THREE.Vector3, calf: THREE.Vector3): void {
  b.aim(`thigh_${s}`, `calf_${s}`, thigh)
  b.aim(`calf_${s}`, `foot_${s}`, calf)
}
/** Bend a bone forward (+) or back (-) about the body's side axis; tilt it toward its left (+) about F. */
function bend(b: Body, bone: string, fwd: number, tilt = 0, turn = 0): void {
  if (fwd) b.twist(bone, X, fwd) // about +x (the body's left), a positive turn tips the top forward toward +z
  if (tilt) b.twist(bone, F, -tilt)
  if (turn) b.twist(bone, U, turn)
}
/** The hands' fingers in a shape (hands.ts), settled at once. */
function slackHands(b: Body, r: number): void {
  const shape: HandShape = r > 0.7 ? 'loose' : 'limp'
  for (let i = 0; i < 12; i++) poseHands(b, 0.5, 0, shape)
}

const POSES: Record<CorpsePose, (b: Body, r: number) => void> = {
  // on his back: arms flung out, one knee up and fallen sideways, head rolled to one side
  back(b, r) {
    bend(b, 'spine_02', 0.05, (r - 0.5) * 0.2)
    bend(b, 'Head', -0.15, 0, (r > 0.5 ? 1 : -1) * (0.7 + r * 0.4))
    arm(b, 'l', dir(0.1, -0.35 + r * 0.5, 0.9), dir(0.35, -0.1 + r * 0.6, 0.6))
    arm(b, 'r', dir(0.05, -0.75, -0.6), dir(0.4, -0.7, -0.3))
    leg(b, 'l', dir(0.05, -1, 0.18), dir(-0.05, -1, 0.15))
    leg(b, 'r', dir(0.55, -0.8, -0.35), dir(-0.2, -1, -0.55))
    slackHands(b, r)
  },
  // face down: one arm under the chest, the other above the head; a leg drawn up and out
  face(b, r) {
    bend(b, 'spine_03', 0, 0.12)
    bend(b, 'Head', 0.1, 0, (r > 0.5 ? 1 : -1) * 1.1)
    arm(b, 'l', dir(-0.15, 0.85, 0.5), dir(0.15, 0.9, 0.2))
    arm(b, 'r', dir(0.35, -0.75, -0.3), dir(0.7, -0.1, 0.6))
    leg(b, 'l', dir(0.25, -0.85, 0.5), dir(-0.75, -0.6, 0.2))
    leg(b, 'r', dir(0, -1, -0.12), dir(-0.1, -1, -0.1))
    slackHands(b, r)
  },
  // on his side, curled round a wound: knees drawn up, arms in, head down
  curled(b, r) {
    bend(b, 'spine_01', 0.35); bend(b, 'spine_02', 0.3); bend(b, 'spine_03', 0.25)
    bend(b, 'neck_01', 0.35); bend(b, 'Head', 0.2, 0.1 * r)
    arm(b, 'l', dir(0.75, -0.55, 0.25), dir(0.2, 0.6, -0.75))
    arm(b, 'r', dir(0.8, -0.45, -0.25), dir(0.35, 0.5, 0.75))
    leg(b, 'l', dir(0.85, -0.5, 0.15), dir(-0.6, -0.8, 0.05))
    leg(b, 'r', dir(0.7, -0.7, -0.1), dir(-0.75, -0.65, 0))
    slackHands(b, 0.8)
  },
  // face down reaching forward, as if crawling for the trench when he died
  reach(b, r) {
    bend(b, 'spine_02', 0, -0.12); bend(b, 'Head', -0.25, 0, (r - 0.5) * 1.4)
    arm(b, 'l', dir(0.05, 0.95, 0.3), dir(0.15, 1, 0.1))
    arm(b, 'r', dir(0.1, 0.7, -0.7), dir(0.25, 0.85, -0.45))
    leg(b, 'l', dir(0.1, -1, 0.35), dir(-0.25, -1, 0.3))
    leg(b, 'r', dir(0.4, -0.85, -0.45), dir(-0.5, -0.8, -0.3))
    slackHands(b, 0.2 + r * 0.3)
  },
  // hung on the wire: standing, folded over at the hips, arms and head hanging
  hung(b, r) {
    // draped over a strand at the hips: the trunk folded down past level (hips higher than the chest),
    // knees buckled, arms and head hanging toward the ground
    bend(b, 'spine_01', 1.25); bend(b, 'spine_02', 0.5); bend(b, 'spine_03', 0.35, (r - 0.5) * 0.3)
    bend(b, 'neck_01', 0.35); bend(b, 'Head', 0.35, (r - 0.5) * 0.6)
    arm(b, 'l', dir(-0.05, -1, 0.15), dir(-0.1, -1, 0.05))
    arm(b, 'r', dir(0.1, -1, -0.2), dir(-0.05, -1, -0.1))
    leg(b, 'l', dir(0.35, -0.95, 0.12), dir(-0.45, -0.9, 0.05))
    leg(b, 'r', dir(0.45, -0.9, -0.1), dir(-0.35, -0.95, -0.08))
    slackHands(b, 0.6)
  },
}
