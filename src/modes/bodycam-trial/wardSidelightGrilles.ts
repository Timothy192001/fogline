import { Builder, generator, HALL, type Vec } from './asylum.ts'

// The arch shoulders reach 1.37 m. Leave a strip of plaster there and
// stop short of the side wall's projecting dado at 2.16 m.
const inner = 1.395, outer = 2.13
const bottom = 0.195, top = 2.72
const frame = 0.044
// Lower glazing bar in asylum.leaf(), including the gap under the leaf.
const sill = 2.73 * 0.52 + 0.065, head = 2.73 - 0.135
const rail = 0.01 + sill + (head - sill) / 3

// Both surfaces are batched along the entire corridor. Look for the four
// front corners on EACH side, in hall space. On the timber these are the
// corners of the flat face left inside the 14 mm bevel.
function bothFaces(points: ArrayLike<number>, x0: number, x1: number, y0: number, y1: number, z: number) {
  let found = 0
  const near = (x: number, target: number) => Math.abs(x - target) < 0.001
  for (let i = 0; i + 2 < points.length; i += 3) {
    if (!near(points[i + 2], z)) continue
    const x = Math.abs(points[i]), y = points[i + 1]
    const column = near(x, x0) ? 0 : near(x, x1) ? 1 : -1
    const row = near(y, y0) ? 0 : near(y, y1) ? 1 : -1
    if (column < 0 || row < 0) continue
    found |= 1 << ((points[i] < 0 ? 4 : 0) + row * 2 + column)
    if (found === 0xff) return true
  }
  return false
}

export function fitsWardSidelights(wood: ArrayLike<number>, wall: ArrayLike<number>) {
  return bothFaces(wood, 0.855 + 0.014, 0.985 - 0.014, 0.014, 2.76 - 0.014, HALL.far + 0.1) &&
    bothFaces(wall, 0.86, HALL.wall, 0, HALL.height, HALL.far)
}

/** One sheet for both grilles. Depth is measured out from the plaster. */
export function buildWardSidelights() {
  const random = generator(0x63a11)
  const b = new Builder(random)
  const width = outer - inner, height = top - bottom
  const mid = (bottom + top) / 2
  const pitch = (width - 2 * frame) / 6

  // Store the signed fraction across the face, so wear can roll over
  // either edge. The second component distinguishes iron from the recess.
  function part(centre: Vec, size: Vec, bevel: number, axis?: 0 | 1) {
    const start = b.sheets.get('iron')?.position.length ?? 0
    b.box('iron', centre, size, bevel, 0.84 + 0.28 * random())
    const s = b.sheets.get('iron')!
    for (let i = start; i < s.position.length; i += 3) {
      const j = i / 3 * 2
      s.uv[j] = axis === undefined ? 0 : 2 * (s.position[i + axis] - centre[axis]) / size[axis]
      s.uv[j + 1] = axis === undefined ? 0 : 1
    }
  }

  const z = HALL.far
  for (const side of [-1, 1]) {
    const cx = side * (inner + outer) / 2
    // Fold the edges back to the wall above the dado and to the lower
    // panelling below it. Leave a notch for the full 90 mm cap moulding.
    part([cx, mid, z + 0.097], [width - 0.016, height - 0.016, 0.008], 0.002)
    for (const x of [cx - (width - frame) / 2, cx + (width - frame) / 2]) {
      const from = HALL.dado + 0.024, to = top - 0.01
      part([x, (to + from) / 2, z + 0.05], [0.032, to - from, 0.1], 0.002)
      // The inner foot sits on a raised field, the outer on the back board.
      const seat = Math.abs(x) < 2 ? 0.044 : 0.024
      part([x, 0.6, z + (0.1 + seat) / 2], [0.032, 0.65, 0.1 - seat], 0.002)
      part([x, mid, z + 0.12], [frame, height, 0.052], 0.006, 0)
    }
    for (const y of [bottom + frame / 2, top - frame / 2]) {
      part([cx, y, z + 0.122], [width - 2 * frame, frame, 0.052], 0.005, 1)
    }

    // Tenons disappear into the rails. The face strap ties the bars
    // together, with small, individually peened heads over each joint.
    for (let i = -2; i <= 2; i++) {
      const x = cx + pitch * i
      part([x, mid, z + 0.126], [0.032, height - 2 * frame + 0.014, 0.03], 0.006, 0)
    }
    part([cx, rail, z + 0.145], [width - 0.008, 0.045, 0.015], 0.004, 1)
    for (let i = -3; i <= 3; i++) {
      const x = cx + (Math.abs(i) === 3 ? Math.sign(i) * (width - frame) / 2 : i * pitch)
      const d = 0.018 + 0.003 * random()
      part([x, rail, z + 0.155], [d, d, 0.01], 0.004, 0)
    }
  }
  return b.sheets.get('iron')!
}
