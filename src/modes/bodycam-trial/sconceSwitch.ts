import { Builder, generator, HALL, LAMPS, RIBS, type Vec } from './asylum.ts'

export interface SwitchWall {
  position: ArrayLike<number>
  index: ArrayLike<number>
}

// Dimensions in mm. The back gasket is the widest part of the assembly.
const width = 96, height = 154

export function switchPlacement(wall?: SwitchWall, ribs: readonly number[] = RIBS) {
  const lamp = LAMPS.find(l => l.faulty && l.side === 1)
  if (!wall || !lamp) return
  const z = lamp.z + 0.38, y = HALL.dado + 0.29
  const bottom = y - height / 2000, top = HALL.height - 0.12
  // Include the wider capital at the head of each rib and the shade's hem.
  const half = width / 2000
  if (z - half <= lamp.z + 0.13 || ribs.some(r => Math.abs(z - r) <= 0.15 + half)) return

  // Builder.box emits two triangles per face. Require all four corners of
  // the mounting strip on ONE panel, never the bounds of the whole batch.
  const { position: p, index } = wall
  for (let i = 0; i + 5 < index.length; i += 6) {
    let corners = 0
    for (let j = i; j < i + 6; j++) {
      const k = index[j] * 3
      if (Math.abs(p[k] - HALL.wall) > 0.0005) { corners = 0; break }
      const v = p[k + 1], u = p[k + 2]
      if (v <= bottom || v >= top) {
        if (u <= z - half) corners |= v <= bottom ? 1 : 2
        if (u >= z + half) corners |= v <= bottom ? 4 : 8
      }
    }
    if (corners === 15) return { x: HALL.wall, y, z, top }
  }
}

export type SwitchPlacement = NonNullable<ReturnType<typeof switchPlacement>>

// Local +Z faces the corridor, +X runs toward the entrance. Use the hall's
// bevel normals and carry a palette index through Builder's tint channel.
export function buildSwitch(spot: SwitchPlacement) {
  const b = new Builder(generator(31))
  const palette: Vec[] = [
    [0.012, 0.009, 0.006], // gasket, screw slots
    [0.024, 0.022, 0.018], // blackened conduit
    [0.084, 0.061, 0.036], // oxidised clips
    [0.21, 0.165, 0.098],  // rubbed fasteners
    [0.35, 0.274, 0.158],  // yellowed housing
    [0.69, 0.57, 0.36],    // ivory face
    [0.55, 0.428, 0.237],  // rocker
  ]
  const box = (tint: number, centre: Vec, size: Vec, bevel = 0) =>
    b.box('iron', centre, size, bevel, tint)

  // A dark reveal separates the cast base and the rolled edge of the lid.
  box(0, [0, 0, 3], [width, height, 6], 2)
  box(4, [0, 0, 18], [92, 150, 30], 6)
  box(0, [0, 0, 33], [87, 145, 4], 1)
  box(5, [0, 0, 41], [94, 152, 16], 7)
  box(4, [0, 0, 50], [51, 79, 6], 2.5)
  box(0, [0, 0, 53], [44, 72, 5], 2)
  // Roll in the depth/height plane so the lower lip stands proud.
  b.place([0, 0, 55], -Math.PI / 2, () => {
    box(6, [0, 0, 0], [16, 62, 35], 4)
    for (const y of [-22, -18, -14]) box(5, [8, y, 0], [1.6, 2, 22], 0.6)
  }, 0.19)

  // Close the flared ends of the clips and screw heads. Builder's tube
  // normals are radial, so tip them along the axis for the sloping faces.
  const sheet = b.sheets.get('iron')!
  function flare(y: number, start: number, end: number, r: number, tip: number, tint: number, vertical = false) {
    const point = (d: number): Vec => vertical ? [0, d, 14] : [0, y, d]
    const { normal } = sheet
    const first = normal.length
    b.tube('iron', point(start), point(end), r, tip, 12, tint)
    const slope = (r - tip) / (end - start)
    for (let i = first; i < normal.length; i += 3) {
      normal[i + (vertical ? 1 : 2)] = slope
      const scale = 1 / Math.hypot(1, slope)
      for (let k = i; k < i + 3; k++) normal[k] *= scale
    }
  }

  for (const y of [-55, 55]) {
    flare(y, 48, 49.7, 7, 5, 0)
    flare(y, 49.7, 51.7, 5, 3.9, 3)
    flare(y, 51.7, 52.2, 3.9, 0.1, 3)
    b.place([0, y, 52.2], 0, () => box(0, [0, 0, 0], [6.6, 1.3, 0.4]), y > 0 ? 0.42 : -0.78)
  }

  // A gland enters the top of the base. The pipe runs behind the high
  // horizontal services and terminates inside the timber cornice.
  const end = (spot.top - spot.y) * 1000
  const pipe = (low: number, high: number, radius: number, tint: number) =>
    b.tube('iron', [0, low, 14], [0, high, 14], radius, radius, 12, tint)
  pipe(72, end + 6, 10, 1)
  box(2, [0, 79, 15], [30, 14, 29], 3)
  box(1, [0, 88, 14], [24, 8, 24], 2)
  for (const y of [238, 923, end - 193]) {
    box(1, [0, y, 2], [56, 16, 4], 1)
    flare(0, y - 9, y - 7, 10, 12, 2, true)
    pipe(y - 7, y + 7, 12, 2)
    flare(0, y + 7, y + 9, 12, 10, 2, true)
    for (const x of [-20, 20]) box(3, [x, y, 5], [7, 7, 4], 1.7)
  }
  const { position, normal, color, index } = sheet
  for (let i = 0; i < color.length; i += 3) {
    const rgb = palette[color[i]]
    color[i] = rgb[0]
    color[i + 1] = rgb[1]
    color[i + 2] = rgb[2]
  }
  return { position, normal, color, index }
}
