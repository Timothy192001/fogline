// World-space samples from the animated rig. The ragdoll can travel well
// outside its root, and a pooled root can return upright in a single frame.
const LIMBS = ['upperarm_l', 'upperarm_r', 'calf_l', 'calf_r'] as const
export const CONTACT_BONES = [
  'foot_l', 'ball_l', 'foot_r', 'ball_r', 'pelvis', 'spine_03',
  ...LIMBS,
] as const
type Joint = typeof CONTACT_BONES[number]
interface Point { x: number; y: number; z: number }
export type ContactPose = Partial<Record<Joint, Point>>
export interface ContactFloor { minX: number; maxX: number; minZ: number; maxZ: number; y: number }

interface Patch extends Point {
  joint: Joint
  yaw: number
  width: number
  length: number
  opacity: number
}

// Three zombies and the partner, each with two boots, knees, hips, ribs
// and two shoulders. A single dense prefix is valid for the current draw.
export const MAX_PATCHES = 4 * 8

function supported(p: Point, floor: ContactFloor) {
  return p.x >= floor.minX && p.x <= floor.maxX && p.z >= floor.minZ && p.z <= floor.maxZ
    && Number.isFinite(p.y) && p.y >= floor.y - 0.07
}

// Height of the joint above its resting surface, allowing for the volume
// of the boot or torso. Ease at both ends to suppress small pose jitters.
function weight(p: Point | undefined, floor: ContactFloor, radius: number, fade: number) {
  if (!p || !supported(p, floor)) return 0
  const t = Math.max(0, Math.min(1, (p.y - floor.y - radius) / fade))
  return 1 - t * t * (3 - 2 * t)
}

export class ContactFrame {
  readonly patches = Array.from({ length: MAX_PATCHES }, (): Patch => ({
    joint: 'pelvis', x: 0, y: 0, z: 0, yaw: 0, width: 0, length: 0, opacity: 0,
  }))
  count = 0

  clear() { this.count = 0 }

  private patch(joint: Joint, x: number, y: number, z: number, yaw: number,
    width: number, length: number, opacity: number) {
    if (this.count >= MAX_PATCHES || opacity < 1 / 255) return
    const p = this.patches[this.count++]
    p.joint = joint
    p.x = x
    p.y = y
    p.z = z
    p.yaw = yaw
    p.width = width
    p.length = length
    p.opacity = opacity
  }

  private boot(joint: 'foot_l' | 'foot_r', ankle: Point | undefined, ball: Point | undefined,
    floor: ContactFloor, load: number) {
    if (!ankle || !supported(ankle, floor)) return
    // The ankle joint starts higher, so give it a shorter fade. Both
    // ends should be nearly clear by the time they rise to 20 cm.
    const heel = weight(ankle, floor, 0.085, 0.12)
    const toe = weight(ball, floor, 0.03, 0.16)
    const total = heel + toe
    if (!total) return

    // Rock onto the toe on push-off. Shorten the footprint as the sole
    // turns upright, down to a round spot if only one end is supported.
    const dx = ball && toe ? ball.x - ankle.x : 0
    const dz = ball && toe ? ball.z - ankle.z : 0
    const t = toe / total
    const span = Math.min(0.2, Math.hypot(dx, dz)) * 4 * t * (1 - t)
    this.patch(joint, ankle.x + dx * t, floor.y, ankle.z + dz * t,
      Math.atan2(dx, dz), 0.32, 0.32 + span * 1.45, load * (0.4 * heel + 0.36 * toe))
  }

  add(pose: ContactPose, floor: ContactFloor) {
    const hips = pose.pelvis, ribs = pose.spine_03
    const hip = weight(hips, floor, 0.14, 0.21)
    const chest = weight(ribs, floor, 0.15, 0.21)
    // Transfer load as the torso lands, not on the killing shot. Feet
    // still touching the floor keep a lighter contact after the collapse.
    const load = 1 - 0.3 * (hip + chest)
    this.boot('foot_l', pose.foot_l, pose.ball_l, floor, load)
    this.boot('foot_r', pose.foot_r, pose.ball_r, floor, load)

    // Overlap two soft lobes along the actual spine. A seated pelvis
    // alone leaves a compact spot, without projecting an airborne chest.
    const yaw = hips && ribs && hip && chest ? Math.atan2(ribs.x - hips.x, ribs.z - hips.z) : 0
    if (hips && hip) this.patch('pelvis', hips.x, floor.y, hips.z, yaw, 0.61, 0.61 + 0.2 * chest, 0.74 * hip)
    if (ribs && chest) this.patch('spine_03', ribs.x, floor.y, ribs.z, yaw, 0.57, 0.57 + 0.19 * hip, 0.65 * chest)

    // The ragdoll pivots about the upper arm and knee joints. Sample both
    // sides independently so a raised shoulder never prints through.
    for (const joint of LIMBS) {
      const p = pose[joint]
      if (!p) continue
      const knee = joint === 'calf_l' || joint === 'calf_r'
      const k = weight(p, floor, 0.075, 0.15)
      if (k) this.patch(joint, p.x, floor.y, p.z, yaw, knee ? 0.28 : 0.39,
        knee ? 0.34 : 0.46, (knee ? 0.38 : 0.55) * k)
    }
  }
}
