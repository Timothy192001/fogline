// Dimensions of the loaded characters. Damage, wounds, spatter and wall
// penetration must all use the same shapes, including the upper chest.
export type Part = 'head' | 'torso' | 'limb'
export type Limb = 'arm_l' | 'arm_r' | 'leg_l' | 'leg_r'
type Shape = [from: string, to: string, radius: number, part: Part, limb?: Limb]

export const TRUNK: Shape[] = [
  ['neck_01', 'Head', 0.13, 'head'],
  ['pelvis', 'spine_03', 0.165, 'torso'],
  ['spine_03', 'neck_01', 0.145, 'torso'],
]

export const BODY: Shape[] = [
  ...TRUNK,
  ...(['l', 'r'] as const).flatMap((s): Shape[] => [
    [`upperarm_${s}`, `lowerarm_${s}`, 0.06, 'limb', `arm_${s}`],
    [`lowerarm_${s}`, `hand_${s}`, 0.055, 'limb', `arm_${s}`],
    [`thigh_${s}`, `calf_${s}`, 0.095, 'limb', `leg_${s}`],
    [`calf_${s}`, `foot_${s}`, 0.07, 'limb', `leg_${s}`],
  ]),
]
