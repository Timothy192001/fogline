// One capsule per contact, in metres. The renderer samples its distance at
// floor level, so lifting one end still leaves a shadow under the planted end.
export const FEET = [
  ['foot_l', 'ball_l', 0.085], ['foot_r', 'ball_r', 0.085],
] as const

export const FALLEN = [
  ['pelvis', 'spine_03', 0.17], ['neck_01', 'Head', 0.105],
  ['thigh_l', 'calf_l', 0.095], ['thigh_r', 'calf_r', 0.095],
  ['calf_l', 'foot_l', 0.07], ['calf_r', 'foot_r', 0.07],
  ['upperarm_l', 'lowerarm_l', 0.07], ['upperarm_r', 'lowerarm_r', 0.07],
  ['lowerarm_l', 'hand_l', 0.055], ['lowerarm_r', 'hand_r', 0.055],
] as const

export const CONTACT_STRIDE = 7
export const REACH = 2.5 // radii to the soft edge
interface Point { x: number; y: number; z: number }

/** Pack surface clearances instead of bone heights. Return the next free slot. */
export function writeContact(data: Float32Array, slot: number, a: Point, b: Point, radius: number, floor: number) {
  const i = slot * CONTACT_STRIDE
  const h0 = Math.max(0, a.y - floor - radius)
  const h1 = Math.max(0, b.y - floor - radius)
  if (Math.min(h0, h1) >= REACH * radius || i + CONTACT_STRIDE > data.length) return slot

  data[i] = a.x
  data[i + 1] = h0
  data[i + 2] = a.z
  data[i + 3] = radius
  data[i + 4] = b.x
  data[i + 5] = h1
  data[i + 6] = b.z
  return slot + 1
}
