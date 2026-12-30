import { DOORS, HALL, generator, type Sheet } from './asylum.ts'

interface Seat {
  x: number
  y: number
  z: number
  width: number
  height: number
}

/** The asylum batches its leaves into the timber mesh. Find the flat face of
 * the lock rail, in that mesh's coordinates. A name alone could also match a
 * different layout, a boarded leaf or a gap while the hall is streaming. */
export function lockRail(position: ArrayLike<number>, index: ArrayLike<number>): Seat | undefined {
  const door = DOORS.find(d => d.side === -1 && d.at === -0.1 && d.ajar === 0 && !d.boarded)
  if (!door) return
  const front = -HALL.wall - 0.05 + 0.045 / 2
  const middle = 0.01 + (door.height - 0.02) * 0.52
  // The 10 mm latch-side clearance is all on one side of the opening.
  const centre = door.at - 0.005
  const near = (a: number, b: number) => Math.abs(a - b) < 0.0001

  // Builder.box emits each rectangle as two indexed triangles. On this
  // leaf the first runs up then across (+Y, +Z), facing the hall (+X).
  for (let i = 0; i + 5 < index.length; i += 3) {
    const a = 3 * index[i], x = position[a]
    if (!near(x, front)) continue
    const b = 3 * index[i + 1], c = 3 * index[i + 2], d = 3 * index[i + 5]
    if (index[i + 3] !== index[i + 2] || index[i + 4] !== index[i + 1] ||
        !near(position[b], x) || !near(position[c], x) || !near(position[d], x)) continue
    const bottom = position[a + 1], top = position[b + 1]
    const left = position[a + 2], right = position[c + 2]
    if (!near(position[c + 1], bottom) || !near(position[b + 2], left) ||
        !near(position[d + 1], top) || !near(position[d + 2], right)) continue
    const y = (bottom + top) / 2, z = (left + right) / 2
    const width = right - left, height = top - bottom
    if (near(y, middle) && near(z, centre) && width > 0.69 && width < door.width - 0.22 &&
        height > 0.11 && height < 0.13) return { x, y, z, width, height }
  }
}

// Cross section from the bed through a rolled lip to the recessed field.
// Inward distance and rise in mm, outward normal angle in degrees, and
// linear timber tint. The dark arris at the foot seats the piece even when
// the light is nearly coaxial with the camera.
const section = [
  [0, -1, 87, 0.16],
  [0.6, 4, 72, 0.25],
  [4, 9, 47, 0.67],
  [8, 12, 19, 1.24],
  [11, 12.5, 0, 1.55],
  [14, 11.6, -36, 1.06],
  [18, 5, -51, 0.24],
  [20, 4, -12, 0.29],
  [25, 4, 0, 0.43],
] as const

/** Sweep one continuous profile around two round ends. The straight runs
 * are subdivided too, so worn patches can break up the highlight in raking
 * light. +X is proud of the door, -Z is right as seen from the corridor. */
export function carveCartouche(seat: Seat): Sheet {
  const { x, y, z } = seat
  const radius = (seat.height - 0.018) / 2
  const span = (seat.width - 0.024) / 2 - radius
  const position: number[] = [], normal: number[] = [], color: number[] = []
  const uv: number[] = [], index: number[] = []
  const random = generator(0x42c3)
  const arc = 12, run = 24, half = arc + run, stride = section.length

  function vertex(u: number, v: number, rise: number, tint: number, nx: number, ny: number, nz: number) {
    position.push(x + rise, y + v, z - u)
    normal.push(nx, ny, nz)
    // Keep the rail's grain direction and metre scale. Centre the field
    // on a scuffed, rougher part of the varnish to soften head-on glare.
    uv.push(0.40 + v, 0.90 - u)
    color.push(tint, tint, tint)
  }

  for (const side of [1, -1]) {
    for (let i = 0; i < half; i++) {
      const angle = Math.PI * (Math.min(i / arc, 1) - 0.5)
      const du = side * Math.cos(angle), dv = side * Math.sin(angle)
      const centre = side * span * (1 - 2 * Math.max(0, i - arc) / run)
      // Rubbed-through varnish exposes paler fibres on the crest. Small
      // dents follow the same patch across the roll, dying out at its base.
      const wear = random() ** 2, nick = random() ** 12
      for (const [inset, rise, degrees, tint] of section) {
        const r = radius - inset * 0.001, tilt = degrees * Math.PI / 180
        const crown = Math.max(0, 1 - Math.abs(inset - 11) / 8)
        const light = tint * (1 + crown * (0.65 * wear - 0.65 * nick))
        vertex(centre + du * r, dv * r, 0.001 * (rise - 1.4 * nick * crown), light,
          Math.cos(tilt), dv * Math.sin(tilt), -du * Math.sin(tilt))
      }
    }
  }
  for (let i = 0; i < 2 * half; i++) {
    const next = (i + 1) % (2 * half)
    for (let j = 0; j < stride - 1; j++) {
      const a = i * stride + j, b = next * stride + j
      index.push(a, b, a + 1, a + 1, b, b + 1)
    }
  }

  // Fill the field with two half-discs and a strip, sharing the inner lip.
  const edge = (i: number) => (i % (2 * half) + 1) * stride - 1
  for (const start of [0, half]) {
    for (let i = 1; i < arc - 1; i++) index.push(edge(start), edge(start + i), edge(start + i + 1))
  }
  for (let i = 0; i < run; i++) {
    const a = arc + i, b = 2 * half - i
    index.push(edge(a), edge(a + 1), edge(b), edge(b), edge(a + 1), edge(b - 1))
  }
  return { position, normal, color, uv, index }
}
