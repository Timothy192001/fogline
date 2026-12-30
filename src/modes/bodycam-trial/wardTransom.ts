import { Builder, generator, HALL, type Vec } from './asylum.ts'
import { WARD } from './wardWarningLamp.ts'

// The header isn't a separate object. Find all four corners of the flat
// top of its bevel in the combined timber buffer. Ignore the identical
// headers of the two shut doors and the ceiling ribs on either side.
function hasHeader(wood: ArrayLike<number>) {
  const x = 1.06 - WARD.bevel
  const y = WARD.trimBottom + 0.17
  const z = HALL.far + 0.03
  const halfDepth = 0.10 - WARD.bevel
  let corners = 0
  for (let i = 0; i + 2 < wood.length; i += 3) {
    if (Math.abs(wood[i + 1] - y) < 0.001 && Math.abs(Math.abs(wood[i]) - x) < 0.001 &&
        Math.abs(Math.abs(wood[i + 2] - z) - halfDepth) < 0.001) {
      corners |= 1 << ((wood[i] > 0 ? 1 : 0) + (wood[i + 2] > z ? 2 : 0))
      if (corners === 15) return true
    }
  }
  return false
}

export function transomLayout(wood?: ArrayLike<number>) {
  if (!wood || !hasHeader(wood)) return
  const bottom = WARD.trimBottom + 0.17 + 0.012
  const top = HALL.height - 0.12 - 0.018
  const width = 1.97 // outside of jamb to outside of jamb
  const rail = 0.044, bar = 0.036
  const pitch = (width - 0.08) / 14
  const uprights = Array.from({ length: 15 }, (_, i) => (i - 7) * pitch)
  const rails = [bottom + rail / 2, top - rail / 2]
  return { bottom, top, width, rail, bar, pitch, uprights, rails }
}

export type Transom = NonNullable<ReturnType<typeof transomLayout>>

/** Hall-local metres. The sheet sits against the plaster, with air behind
 * the bars and the tenons buried in the two rails. All one indexed batch. */
export function transomSheet(layout: Transom) {
  const { bottom, top, width, rail, bar, uprights, rails } = layout
  const mid = (top + bottom) / 2
  const random = generator(0x41ac)
  const b = new Builder(random)
  const z = HALL.far

  // Signed distance across the stock and half its width, in metres. This
  // lets wear continue around the rounded corners without texture seams.
  // A zero width marks the soot-dark backing.
  function stock(centre: Vec, size: Vec, radius: number, axis?: 0 | 1, roll = 0) {
    const start = b.sheets.get('iron')?.position.length ?? 0
    b.place(centre, 0, () => b.box('iron', [0, 0, 0], size, radius, 0.85 + random() * 0.3), roll)
    const s = b.sheets.get('iron')!
    for (let i = start; i < s.position.length; i += 3) {
      const j = i / 3 * 2
      const dx = s.position[i] - centre[0], dy = s.position[i + 1] - centre[1]
      s.uv[j] = axis === undefined ? 0 : axis === 1 ? dy : dx * Math.cos(roll) + dy * Math.sin(roll)
      s.uv[j + 1] = axis === undefined ? 0 : size[axis] / 2
    }
  }

  stock([0, mid, z + 0.007], [width - 0.012, top - bottom - 0.012, 0.014], 0.002)
  for (const x of uprights) {
    stock([x, mid, z + 0.061], [bar, top - bottom - 2 * rail + 0.016, 0.039], 0.007, 0)
  }
  for (const y of rails) {
    stock([0, y, z + 0.051], [width, rail, 0.084], 0.006, 1)
    // Square peened heads at the ends and every other socket.
    for (let i = 0; i < uprights.length; i += 2) {
      stock([uprights[i], y, z + 0.095], [0.021, 0.021, 0.009], 0.004, 0, (random() - 0.5) * 0.32)
    }
  }
  return b.sheets.get('iron')!
}
