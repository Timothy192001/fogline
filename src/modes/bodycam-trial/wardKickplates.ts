import { Builder, HALL, generator } from './asylum.ts'

// buildAsylum hangs both leaves along local +X. Turning the right one
// half a turn puts its corridor-facing surface on local -Z.
export const WARD_LEAVES = [
  { x: -0.855, y: 0.01, z: HALL.far - 0.05, yaw: 1.72, face: 1 },
  { x: 0.855, y: 0.01, z: HALL.far - 0.05, yaw: Math.PI - 0.85, face: -1 },
] as const

export type WardLeaf = typeof WARD_LEAVES[number]

// Leave a narrow reveal around the stiles and between the foot and lock
// rails. The raised wooden field underneath is 3/4 of the full thickness.
const gap = 0.009
const bottom = 0.22 + gap
const top = 2.73 * 0.36 - 0.065 - gap
export const PLATE = {
  width: 0.85 - 2 * (0.11 + gap), height: top - bottom,
  back: 0.045 * 0.75 / 2, thickness: 0.004,
} as const

/** One shallow folded edge. Keep the vertices relative to the hinge so
 * the same mesh can move straight from the baked pose onto a swinging leaf. */
export function kickplateSheet(leaf: WardLeaf) {
  const { width, height, back, thickness } = PLATE
  const b = new Builder(generator(18))
  const x = 0.85 / 2, y = (bottom + top) / 2
  b.box('iron', [x, y, leaf.face * (back + thickness / 2)], [width, height, thickness], 0.0017)
  const sheet = b.sheets.get('iron')!
  // Project the finish around the bevel as well. Front view, in metres.
  for (let i = 0; i < sheet.position.length / 3; i++) {
    sheet.uv[i * 2] = (sheet.position[i * 3] - x) * leaf.face
    sheet.uv[i * 2 + 1] = sheet.position[i * 3 + 1] - y
  }
  return sheet
}

interface Part {
  name: string
  userData: { bodycamSwings?: boolean }
  matrix: { elements: ArrayLike<number> }
}

/** doorSwing writes its matrices directly. Position stays at zero and
 * glass and iron have the very same hinge as the timber. */
export function movingTimber<T extends Part>(parts: readonly T[], leaf: WardLeaf): T | undefined {
  return parts.find(part => {
    if (part.name !== 'Asylum wood' || !part.userData.bodycamSwings) return false
    const m = part.matrix.elements
    return Math.abs(m[12] - leaf.x) < 0.001 && Math.abs(m[13] - leaf.y) < 0.001 &&
      Math.abs(m[14] - leaf.z) < 0.001
  })
}

/** The hall can arrive before either cut. Track the two parents independently,
 * including a new hall or timber with an identical name and transform. */
export function followKickplate<T extends Part & { children: T[] }>(leaf: WardLeaf,
  place: (parent: T | undefined, baked: boolean) => void) {
  let current: T | undefined
  return (roots: readonly T[]) => {
    const hall = roots.find(root => root.name === 'Asylum corridor')
    const timber = hall && movingTimber(hall.children, leaf)
    const parent = timber ?? hall
    if (parent === current) return
    place(parent, !timber)
    current = parent
  }
}
