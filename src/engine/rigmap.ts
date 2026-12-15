// The 62-bone Mixamo-style rig (single Hips root: the WW2 rifleman, the WW2 zombie variants) under the bone names the
// rest of Fogline reads (the UE / Forge names: pelvis, spine_01..03, neck_01, Head, upperarm_l, ...). A character
// loaded with meta.rig = 'mixamo' gets every name below added to its `bones` map, pointing at its own Mixamo bone, so
// hit capsules (limbs.ts PARTS), headshots, severing, the ragdoll, hands, gait and poses work unchanged.
// Pure data (no three): unit-tested in rigmap.test.ts.

const SIDES: [string, string][] = [['l', 'Left'], ['r', 'Right']]
const FINGERS: [string, string][] = [['index', 'Index'], ['middle', 'Middle'], ['ring', 'Ring'], ['pinky', 'Pinky'], ['thumb', 'Thumb']]

/** Fogline (UE) bone name → Mixamo bone name. */
export const UE_TO_MIXAMO: Readonly<Record<string, string>> = (() => {
  const m: Record<string, string> = {
    root: 'Hips', pelvis: 'Hips', spine_01: 'Spine', spine_02: 'Spine1', spine_03: 'Spine2', neck_01: 'Neck', Head: 'Head',
  }
  for (const [s, S] of SIDES) {
    Object.assign(m, {
      [`clavicle_${s}`]: `${S}Shoulder`, [`upperarm_${s}`]: `${S}Arm`, [`lowerarm_${s}`]: `${S}ForeArm`, [`hand_${s}`]: `${S}Hand`,
      [`thigh_${s}`]: `${S}UpLeg`, [`calf_${s}`]: `${S}Leg`, [`foot_${s}`]: `${S}Foot`, [`ball_${s}`]: `${S}ToeBase`,
    })
    for (const [f, F] of FINGERS) for (const i of [1, 2, 3]) m[`${f}_0${i}_${s}`] = `${S}Hand${F}${i}`
  }
  return m
})()

/** The Mixamo bones every 'mixamo' character must have (the hit capsules and the ragdoll need them). */
export const MIXAMO_REQUIRED = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
  'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase'] as const

/** Strip an exporter prefix ("mixamorig:Hips", "mixamorig_Hips") to the plain bone name. */
export function plainBone(name: string): string {
  return name.replace(/^mixamorig\d*[:_]/, '')
}

/** Add the Fogline names to a bone map keyed by the model's own names (a name already there is left alone). */
export function aliasBones<B>(bones: Map<string, B>): Map<string, B> {
  const plain = new Map<string, B>()
  for (const [n, b] of bones) plain.set(plainBone(n), b)
  for (const [ue, mx] of Object.entries(UE_TO_MIXAMO)) {
    const b = plain.get(mx)
    if (b !== undefined && !bones.has(ue)) bones.set(ue, b)
  }
  for (const [n, b] of plain) if (!bones.has(n)) bones.set(n, b)
  return bones
}
