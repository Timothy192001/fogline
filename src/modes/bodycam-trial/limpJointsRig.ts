// Gives a character's ragdoll knees, elbows, hips, back, neck and waist that only
// turn as far as a person's. The limits and the physics are in limpJoints.ts.
import * as THREE from 'three'
import type { Character } from '../../engine/character.ts'
import { RAGDOLL, type Ragdoll } from '../../engine/ragdoll.ts'
import { JOINTS, LimpBody, type Vec } from './limpJoints.ts'

/** Sticks that may stretch still hold this share of their length, as in the engine. */
const SHORTEST = 0.45

const q = new THREE.Quaternion(), v = new THREE.Vector3(), scale = new THREE.Vector3()

/** The way each bone's joint folds, in the bone's own space. */
function findFolds({ bones, detail }: Character) {
  const folds = new Map<THREE.Bone, THREE.Vector3>()
  const skeleton = detail.high[0]?.skeleton
  if (!skeleton) return folds
  // The bind pose stands facing +Z, with its elbows a little bent.
  const bind = (name: string) => skeleton.boneInverses[skeleton.bones.indexOf(bones.get(name)!)]?.clone().invert()
  const point = (name: string) => {
    const matrix = bind(name)
    return matrix && new THREE.Vector3().setFromMatrixPosition(matrix)
  }
  for (const name of new Set(JOINTS.map(joint => joint.bone))) {
    const bone = bones.get(name), rest = bind(name)
    if (!bone || !rest) continue
    // Hips, back and neck fold forward, and knees back.
    const fold = new THREE.Vector3(0, 0, name.startsWith('thigh') ? -1 : 1)
    if (name.startsWith('upperarm')) {
      const side = name.slice(-2), shoulder = point(name), elbow = point('lowerarm' + side), hand = point('hand' + side)
      if (!shoulder || !elbow || !hand) continue
      const upper = elbow.clone().sub(shoulder).normalize()
      fold.subVectors(hand, elbow)
      fold.addScaledVector(upper, -fold.dot(upper)).normalize()
    }
    rest.decompose(v, q, scale)
    folds.set(bone, fold.applyQuaternion(q.invert()))
  }
  return folds
}

/** From now on this ragdoll falls with joints. Only this one: the engine's own
 * step still serves every other mode. */
export function limitJoints(character: Character, ragdoll: Ragdoll) {
  const folds = findFolds(character), start = ragdoll.start
  ragdoll.start = push => {
    if (!start.call(ragdoll, push)) return false
    // The bones still hold the last pose, so they say which way each joint faces.
    const ways = new Map<string, Vec>()
    for (const [bone, fold] of folds) ways.set(bone.name, v.copy(fold).applyQuaternion(bone.getWorldQuaternion(q)).toArray())
    const body = new LimpBody(ragdoll['p'], ways)
    const world = { gravity: RAGDOLL.gravity, damp: RAGDOLL.damp, shortest: SHORTEST }
    ragdoll['step'] = h => body.step(ragdoll['p'], ragdoll['o'], ragdoll['s'], ragdoll['len'], h, ragdoll['ground'], world)
    return true
  }
}
