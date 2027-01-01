import * as THREE from 'three'
import { FINGER_PAD, WRIST_LIMIT, liftAngle } from './handContact.ts'

// Allow for the sleeve cuff around the 4 cm ragdoll wrist.
const CUFF_RADIUS = 0.042
const at = new THREE.Vector3(), offset = new THREE.Vector3(), axis = new THREE.Vector3()
const inverse = new THREE.Quaternion(), turn = new THREE.Quaternion()

/** Rotate a chain up around the joint, without changing any bone lengths. */
function lift(joint: THREE.Bone, wrist: THREE.Bone, fingers: THREE.Bone[], floor: number,
  base: THREE.Quaternion, limit: number) {
  joint.getWorldPosition(at)
  // Lifting a fingertip can put a different digit down. Bound the work.
  for (let i = 0; i < 4; i++) {
    joint.updateMatrixWorld(true)
    let lowest = wrist
    let gap = joint === wrist ? 0 : wrist.matrixWorld.elements[13] - floor - CUFF_RADIUS
    for (const digit of fingers) {
      const d = digit.matrixWorld.elements[13] - floor - FINGER_PAD
      if (d < gap) { gap = d; lowest = digit }
    }
    if (gap >= -0.0001) break
    if (i === 0) joint.parent!.getWorldQuaternion(inverse).invert()
    offset.setFromMatrixPosition(lowest.matrixWorld).sub(at)
    const reach = Math.hypot(offset.x, offset.z)
    const angle = liftAngle(reach, offset.y, -gap)
    // Cross the contact vector with world up, then turn in parent space.
    if (reach < 1e-6) axis.set(1, 0, 0)
    else axis.set(-offset.z / reach, 0, offset.x / reach)
    turn.setFromAxisAngle(axis.applyQuaternion(inverse), angle)
    joint.quaternion.premultiply(turn).normalize()
    const total = base.angleTo(joint.quaternion)
    if (total > limit) {
      joint.quaternion.slerp(base, 1 - limit / total)
      break
    }
  }
}

export function fallenHand(bones: Map<string, THREE.Bone>, side: 'l' | 'r') {
  const wrist = bones.get(`hand_${side}`), elbow = bones.get(`lowerarm_${side}`)
  if (!wrist || !elbow) return
  const fingers: THREE.Bone[] = []
  wrist.traverse(child => {
    if (child !== wrist && child instanceof THREE.Bone) fingers.push(child)
  })
  const previous = new THREE.Quaternion(), raw = new THREE.Quaternion()
  let touching = false

  return {
    reset() { touching = false },
    settle(floor: number, dt: number) {
      if (!touching && wrist.getWorldPosition(at).y > floor + 0.3) return
      raw.copy(wrist.quaternion).normalize()
      // Physics writes the original grip on every step. Retain the last
      // correction through a bounce and release it as the hand lifts.
      if (touching) wrist.quaternion.slerp(previous, Math.exp(-12 * dt))
      else previous.copy(raw)
      lift(wrist, wrist, fingers, floor, raw, WRIST_LIMIT)
      previous.rotateTowards(wrist.quaternion, 30 * dt)
      wrist.quaternion.copy(previous)
      touching = raw.angleTo(previous) > 0.001
      // The reconstructed wrist can dip under the simulated contact point.
      // Take up the remaining error at the elbow instead of folding the hand.
      lift(elbow, wrist, fingers, floor, raw.copy(elbow.quaternion).normalize(), 0.4)
    },
  }
}
