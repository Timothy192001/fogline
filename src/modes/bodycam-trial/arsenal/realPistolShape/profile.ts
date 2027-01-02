// Model drawings in mm, +Y up, -Z forward. The two rigs have different
// origins, magwell rake and ejection points. Keep the bore as the datum.
export const mm = 0.001
export const bore = 36
export const slideWidth = 27.4
export const deck = 48
export const front = -157
export const rear = 31
export const sightHeight = 6
export const seatDepth = 73
export const baseDepth = 80

export function layout(fallback = false) {
  return {
    offsetY: fallback ? -17 : 0,
    port: fallback ? -52 : -24,
    muzzle: fallback ? -166 : -161,
    rake: fallback ? 0.19 : 0.3,
    seatY: fallback ? 17 : -2,
    seatZ: fallback ? 0 : 4,
    // The second rig's mag origin is higher up the grip.
    feed: fallback ? 19 : 0,
  }
}
export type Layout = ReturnType<typeof layout>

// Section stations of the slide. Each groove has a bright cutting edge,
// a recessed land and a shallow ramp back out. The port ends on full lands.
export function stations(port: number) {
  const rows = [
    { z: front, inset: 0, taper: 1.7 },
    { z: front + 2, inset: 0, taper: 0.65 },
    { z: front + 13, inset: 0, taper: 0 },
    { z: rear - 1, inset: 0, taper: 0 },
    { z: rear, inset: 0, taper: 0.85 },
  ]
  for (const z of [port - 17, port + 17]) rows.push({ z, inset: 0, taper: 0 })
  for (const [first, count] of [[-139, 6], [-2, 8]]) {
    for (let i = 0; i < count; i++) {
      const z = first + i * 3.75
      for (const [step, inset] of [[0, 0], [0.38, 0.82], [1.25, 0.82], [2.45, 0]]) {
        rows.push({ z: z + step, inset, taper: 0 })
      }
    }
  }
  return rows.sort((a, b) => a.z - b.z)
}

// Swept octagonal slide with broken corners. Two extra lands delimit
// the open right-hand side of the port. Rake the cuts towards the nose.
export function section({ z, inset, taper }: ReturnType<typeof stations>[number]): [number, number, number][] {
  const w = slideWidth / 2 - taper, side = w - inset, top = deck - taper
  const points: [number, number][] = [
    [-w + 2, 22], [w - 2, 22], [side, 24], [side, 34], [side, 42.5],
    [w - 1, 44], [w - 4.4, top - 0.32], [w - 5, top], [-6, top],
    [-w + 5, top], [-w + 4.4, top - 0.32], [-w + 1, 44], [-side, 42.5], [-side, 24],
  ]
  const cut = (z >= -139 && z <= -117) || (z >= -2 && z <= 27)
  return points.map(([x, y]) => [x, y, cut ? z - (y - bore) * 0.15 : z])
}
