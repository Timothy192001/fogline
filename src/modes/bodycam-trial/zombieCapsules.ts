import type { Capsule, Part, Vec } from './zombieBrain.ts'

/** Bone pairs in shot order. The legacy head radius applies to Daybreak only. */
export const BODY: [from: string, to: string, radius: number, part: Part][] = [
  ['neck_01', 'Head', 0.13, 'head'],
  ['pelvis', 'spine_03', 0.165, 'torso'],
  ...(['l', 'r'] as const).flatMap((s): [string, string, number, Part][] => [
    ['upperarm', 'lowerarm', 0.06, 'limb'], ['lowerarm', 'hand', 0.055, 'limb'],
    ['thigh', 'calf', 0.095, 'limb'], ['calf', 'foot', 0.07, 'limb'],
  ].map(([a, b, r, p]) => [`${a}_${s}`, `${b}_${s}`, r, p] as [string, string, number, Part])),
]

type Joint = { matrixWorld: { elements: ArrayLike<number> } }

function origin(m: ArrayLike<number>): Vec {
  return [m[12], m[13], m[14]]
}

/** All three trial rigs carry the skull along Head's local +Y, with the
 * jaw slightly forward (+Z). The neck-to-head line doesn't turn with it.
 * Use the posed matrix so a flinch moves the lethal volume with the face. */
function skull(m: ArrayLike<number>): Capsule {
  const at = (up: number, forward: number): Vec => [
    m[12] + up * m[4] + forward * m[8],
    m[13] + up * m[5] + forward * m[9],
    m[14] + up * m[6] + forward * m[10],
  ]
  return { a: at(0.015, 0.016), b: at(0.14, 0), radius: 0.104, part: 'head' }
}

/** Damage, wounds, spatter and foley read the same posed bones. The caller
 * updates the world matrices once before tracing a shot. */
export function zombieCapsules(bones: ReadonlyMap<string, Joint>, field: boolean): Capsule[] {
  const body: Capsule[] = []
  for (const [from, to, radius, part] of BODY) {
    const start = bones.get(from), end = bones.get(to)
    if (!start || !end) continue
    const a = origin(start.matrixWorld.elements), b = origin(end.matrixWorld.elements)
    if (part !== 'head') {
      body.push({ a, b, radius, part })
    } else if (field) {
      // Daybreak keeps its original neck axis and reach.
      const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2]
      const k = 0.09 / (Math.hypot(x, y, z) || 1)
      body.push({ a, b: [b[0] + k * x, b[1] + k * y, b[2] + k * z], radius, part })
    } else {
      body.push(skull(end.matrixWorld.elements))
      // Keep the exposed neck hittable without extending the skull into the shirt.
      body.push({ a, b, radius: 0.075, part: 'torso' })
    }
  }
  return body
}
