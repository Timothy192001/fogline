import * as THREE from 'three'
import type { BodycamAPI, BodycamState } from '../registry.ts'
import { FallenShins, StepOver, type BodySample, type Boot, type Vec } from '../partnerStepOver.ts'

// The Flashlight partner lifts a swinging boot over a fallen zombie's leg.
// After the partner's own update (order 15) has posed the walk and sent its
// footsteps, this module reads both boots, raises a swinging ankle with a
// two-bone knee and hip bend while the sole passes over a trouser leg, and
// puts the leg bones back after the frame is drawn. The planted boot, the
// torso, the torch arm and every step event stay exactly as the partner
// module left them.

const PARTNER = 'Flashlight partner'
const SIDES = ['l', 'r'] as const

interface Leg {
  thigh: THREE.Bone
  calf: THREE.Bone
  foot: THREE.Bone
  /** Toe tip, the ball of the foot if the rig has no tip. */
  toe: THREE.Object3D
}

interface Rig { root: THREE.Object3D; legs: Leg[] }

/** A bone's local turn, kept so the clip pose can be put back. */
interface Saved { bone: THREE.Bone; quaternion: THREE.Quaternion }

function boneNamed(root: THREE.Object3D, name: string): THREE.Bone | undefined {
  let found: THREE.Bone | undefined
  root.traverse(o => { if (!found && (o as THREE.Bone).isBone && o.name === name) found = o as THREE.Bone })
  return found
}

function rigOf(root: THREE.Object3D): Rig | null {
  const legs: Leg[] = []
  for (const s of SIDES) {
    const thigh = boneNamed(root, `thigh_${s}`), calf = boneNamed(root, `calf_${s}`), foot = boneNamed(root, `foot_${s}`)
    if (!thigh || !calf || !foot || calf.parent !== thigh || foot.parent !== calf) return null
    const toe = boneNamed(root, `ball_leaf_${s}`) ?? boneNamed(root, `ball_${s}`)
    if (!toe) return null
    legs.push({ thigh, calf, foot, toe })
  }
  return { root, legs }
}

/** Visible all the way up to the scene, so a hidden or detached body is ignored. */
function shown(o: THREE.Object3D, scene: THREE.Scene) {
  for (let n: THREE.Object3D | null = o; n; n = n.parent) {
    if (!n.visible) return false
    if (n === scene) return true
  }
  return false
}

const toVec = (v: THREE.Vector3): Vec => ({ x: v.x, y: v.y, z: v.z })

export function registerBodycamModule(api: BodycamAPI) {
  const { scene } = api
  const fallen = new FallenShins()
  const stride = new StepOver()
  /** Shin bones of each zombie body, or null for a rig without them. */
  const shinBones = new WeakMap<THREE.Object3D, THREE.Bone[] | null>()
  const saved: Saved[] = []
  const spare: THREE.Quaternion[] = []
  let rig: Rig | null = null
  let rigRoot: THREE.Object3D | null = null
  const lastRoot = new THREE.Vector3()
  let rootKnown = false

  const v = new THREE.Vector3(), w = new THREE.Vector3()
  const hip = new THREE.Vector3(), knee = new THREE.Vector3(), ankle = new THREE.Vector3()
  const goal = new THREE.Vector3(), reach = new THREE.Vector3(), pole = new THREE.Vector3(), bend = new THREE.Vector3()
  const q = new THREE.Quaternion(), parent = new THREE.Quaternion(), turned = new THREE.Quaternion()
  const footWorld = new THREE.Quaternion()

  function keep(bone: THREE.Bone) {
    if (saved.some(s => s.bone === bone)) return
    const quaternion = (spare.pop() ?? new THREE.Quaternion()).copy(bone.quaternion)
    saved.push({ bone, quaternion })
  }

  /** Put the clip's leg pose back, before anything else reads or animates it. */
  function restore() {
    if (!saved.length) return
    for (const { bone, quaternion } of saved) {
      bone.quaternion.copy(quaternion)
      spare.push(quaternion)
    }
    // Each thigh carries its calf and boot along.
    for (const { bone } of saved) if (!saved.some(s => s.bone === bone.parent)) bone.updateMatrixWorld(true)
    saved.length = 0
  }

  /** Turn a bone so its child's world offset swings from `from` to `to`. */
  function swing(bone: THREE.Bone, from: THREE.Vector3, to: THREE.Vector3) {
    if (!bone.parent || from.lengthSq() < 1e-10 || to.lengthSq() < 1e-10) return
    q.setFromUnitVectors(from.normalize(), to.normalize())
    bone.getWorldQuaternion(turned).premultiply(q)
    bone.parent.getWorldQuaternion(parent)
    bone.quaternion.copy(parent.invert().multiply(turned))
    bone.updateMatrixWorld(true)
  }

  /** Raise one ankle straight up by `lift`, bending the knee in the clip's own plane. */
  function raise(leg: Leg, lift: number, forward: THREE.Vector3) {
    const { thigh, calf, foot } = leg
    keep(thigh)
    keep(calf)
    keep(foot)
    foot.getWorldQuaternion(footWorld)
    thigh.getWorldPosition(hip)
    calf.getWorldPosition(knee)
    foot.getWorldPosition(ankle)
    const upper = hip.distanceTo(knee), lower = knee.distanceTo(ankle)
    goal.copy(ankle).y += lift
    reach.subVectors(goal, hip)
    const distance = THREE.MathUtils.clamp(reach.length(), Math.abs(upper - lower) + 1e-3, upper + lower - 1e-3)
    reach.normalize()
    // Keep the knee in the plane the clip already bends it in. A straight
    // leg falls back to the partner's facing, so the knee always goes forward.
    v.subVectors(ankle, hip).normalize()
    pole.subVectors(knee, hip)
    pole.addScaledVector(v, -pole.dot(v))
    if (pole.lengthSq() < 1e-6) pole.copy(forward)
    pole.addScaledVector(reach, -pole.dot(reach))
    if (pole.lengthSq() < 1e-8) return
    pole.normalize()
    const along = (upper * upper - lower * lower + distance * distance) / (2 * distance)
    const out = Math.sqrt(Math.max(0, upper * upper - along * along))
    bend.copy(hip).addScaledVector(reach, along).addScaledVector(pole, out)
    swing(thigh, v.subVectors(knee, hip), w.subVectors(bend, hip))
    calf.getWorldPosition(knee)
    foot.getWorldPosition(ankle)
    swing(calf, v.subVectors(ankle, knee), w.copy(hip).addScaledVector(reach, distance).sub(knee))
    // The boot keeps its clip attitude, so the toe rises with the heel.
    foot.parent!.getWorldQuaternion(parent)
    foot.quaternion.copy(parent.invert().multiply(footWorld))
    foot.updateMatrixWorld(true)
  }

  function findPartner(): Rig | null {
    if (rigRoot && rigRoot.parent === scene && rigRoot.name === PARTNER) return rig
    const root = scene.children.find(o => o.name === PARTNER) ?? null
    if (root === rigRoot) return rig
    rigRoot = root
    rig = root ? rigOf(root) : null
    rootKnown = false
    stride.reset()
    return rig
  }

  function bodies(state: BodycamState): BodySample[] {
    const out: BodySample[] = []
    for (const { root, alive } of state.zombies) {
      if (alive || !shown(root, scene)) continue
      let bones = shinBones.get(root)
      if (bones === undefined) {
        const found = SIDES.flatMap(s => [boneNamed(root, `calf_${s}`), boneNamed(root, `foot_${s}`)])
        bones = found.every(Boolean) ? found as THREE.Bone[] : null
        shinBones.set(root, bones)
      }
      if (!bones) continue
      const shins: [Vec, Vec][] = []
      for (let i = 0; i < bones.length; i += 2) {
        // getWorldPosition refreshes the chain above each bone, so a
        // ragdoll pose written this frame is read as posed.
        shins.push([toVec(bones[i].getWorldPosition(v)), toVec(bones[i + 1].getWorldPosition(w))])
      }
      out.push({ key: root, shins })
    }
    return out
  }

  const forward = new THREE.Vector3()

  api.register({
    // Put last frame's pose back ahead of the partner's animation update, in
    // case the frame was not drawn.
    order: 14.5,
    onUpdate: restore,
  })

  api.register({
    order: 16, // after the partner has posed its walk and sent its footsteps
    onUpdate(dt, state) {
      // The order 14.5 hook has already handed the pose back. If it was
      // stopped, the partner has re-posed the legs since: drop the stale copy.
      for (const s of saved) spare.push(s.quaternion)
      saved.length = 0
      const partner = findPartner()
      if (!partner || !shown(partner.root, scene)) {
        fallen.clear()
        return
      }
      const { root, legs } = partner
      const floor = root.getWorldPosition(v).y
      const pace = rootKnown && dt > 0 ? Math.hypot(v.x - lastRoot.x, v.z - lastRoot.z) / dt : 0
      lastRoot.copy(v)
      rootKnown = true

      const shins = fallen.update(dt, floor, bodies(state))
      const boots: Boot[] = legs.map(leg => ({
        ankle: toVec(leg.foot.getWorldPosition(v)),
        toe: toVec(leg.toe.getWorldPosition(w)),
      }))
      const lifts = stride.update(dt, floor, boots, shins, pace)
      forward.set(0, 0, 1).applyQuaternion(root.getWorldQuaternion(q)).setY(0).normalize()
      for (let i = 0; i < legs.length; i++) if (lifts[i] > 5e-4) raise(legs[i], lifts[i], forward)
    },
    // Drawn with the lifted boot. Hand the clip's pose back for the next frame.
    onAfterRender: restore,
    dispose() {
      restore()
      fallen.clear()
      stride.reset()
      rig = rigRoot = null
    },
  })
}
