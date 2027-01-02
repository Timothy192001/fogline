import { Builder, HALL, generator, type Sheet } from './asylum.ts'
import type { Surface } from './stoneFigurePlacement.ts'
import { followWard } from './wardWarningLamp.ts'

// Hall metres. The projecting rib foot ends at -6.935, the door trim at
// -7.87. Keep both swivel arcs inside the rolled edges of the upper tray.
const cx = 1.94, cz = -7.415
const halfWidth = 0.23, halfLength = 0.397, top = 0.72
const wheelRadius = 0.034, trail = 0.018
const posts = [
  { x: -0.183, z: 0.34, yaw: -1.08 }, { x: 0.183, z: 0.34, yaw: -1.91 },
  { x: -0.183, z: -0.34, yaw: 0.92 }, { x: 0.183, z: -0.34, yaw: 1.78 },
]

// Cross section from the underside of the pressing, around the rolled
// bead, down into the well. Radius from the corner centre, height above
// the underside, normal angle in degrees, linear reflectance. Millimetres.
const pressing = [
  [8, 0, -90, 0.029], [24, 0, -90, 0.043], [29, 2, -46, 0.085],
  [31, 6, -10, 0.12], [32, 27, -5, 0.11], [36, 28, -50, 0.21],
  [38, 32, 0, 0.34], [36, 36, 48, 0.38], [32, 38, 90, 0.25],
  [28, 36, 135, 0.145], [26, 32, 180, 0.086], [25, 13, 171, 0.039],
  [21, 8, 123, 0.015], [16, 7, 90, 0.009], [9, 7, 90, 0.024],
]

// Join consecutive sections and close the seam. The tray decks and axle
// heads have convex ends. The leg ends are buried in their mounting plates.
function stitch(s: Sheet, start: number, rings: number, stride: number, cap: boolean) {
  for (let i = 0; i < rings; i++) {
    const base = start + i * stride, next = start + (i + 1) % rings * stride
    for (let j = 0; j < stride - 1; j++) {
      const a = base + j, b = next + j
      s.index.push(a, a + 1, b, b, a + 1, b + 1)
    }
    if (cap && i > 0 && i < rings - 1) {
      const last = stride - 1
      s.index.push(start, base, next, start + last, next + last, base + last)
    }
  }
}

// Swivel bearing, crimped shelf collars, upright and socket in one turning.
const upright = [
  [18, 80, 0, 0.064], [18, 99, 0, 0.064], [19, 101, 0, 0.14],
  [19, 106, 0, 0.14], [15, 108, 65, 0.12], [15, 172, 0, 0.13],
  [20, 175, -30, 0.1], [21, 180, 0, 0.23], [20, 183, 20, 0.12],
  [19, 228, 0, 0.1], [17, 232, 46, 0.23], [15, 233, 0, 0.135],
  [15, 327, 0, 0.2], [15, 640, 0, 0.195], [20, 644, -25, 0.11],
  [21, 649, 0, 0.235], [20, 652, 25, 0.14], [20, 666, 0, 0.12],
]

// Sweep around either a round post or four radiused corners with straight
// tangent runs. Only the upper tray gets the full polished finish.
function sweep(s: Sheet, x: number, y: number, z: number, profile: number[][], lower = false) {
  const tray = profile === pressing, inset = lower ? 0.022 : 0
  const start = s.position.length / 3
  const steps = 5, rings = tray ? 4 * (steps + 1) : 12
  for (let i = 0; i < rings; i++) {
    const q = Math.floor(i / (steps + 1))
    const t = tray ? (q + i % (steps + 1) / steps) * Math.PI / 2 : i * Math.PI * 2 / rings
    const u = Math.cos(t), v = Math.sin(t)
    const dx = tray ? (q === 0 || q === 3 ? 1 : -1) * (halfWidth - inset - 0.038) : 0
    const dz = tray ? (q < 2 ? 1 : -1) * (halfLength - inset - 0.038) : 0
    for (const [radius, rise, angle, tint] of profile) {
      const a = angle * Math.PI / 180
      s.position.push(x + dx + u * radius / 1000, y + rise * (lower ? 0.72 : 1) / 1000, z + dz + v * radius / 1000)
      s.normal.push(u * Math.cos(a), Math.sin(a), v * Math.cos(a))
      const shade = tint * (lower ? 0.52 : 1)
      s.color.push(shade, shade, shade)
    }
  }
  stitch(s, start, rings, profile.length, tray)
}

// Solid rubber tread with rounded shoulders, dished steel hub and a
// proud axle head. Spin the profile about local Z, then swivel about Y.
function caster(b: Builder, s: Sheet, x: number, z: number, yaw: number) {
  const r = wheelRadius
  const profile = [
    // radius, distance along axle, normal angle, reflectance
    [0.005, 0.021, 90, 0.16], [0.006, 0.019, 0, 0.13],
    [0.006, 0.011, 0, 0.055], [0.014, 0.01, 90, 0.09],
    [0.019, 0.012, 90, 0.125], [0.021, 0.011, 90, 0.005],
    [0.03, 0.011, 90, 0.009], [r, 0.007, 0, 0.015],
  ]
  const section = [...profile, ...profile.slice().reverse().map(([d, w, a, tint]) => [d, -w, -a, tint])]
  const sides = 16, start = s.position.length / 3, stride = section.length
  const c = Math.cos(yaw), h = Math.sin(yaw)
  for (let i = 0; i < sides; i++) {
    const t = 2 * Math.PI * i / sides, u = Math.cos(t), v = Math.sin(t)
    for (const [d, w, angle, shade] of section) {
      const a = angle * Math.PI / 180, radial = Math.cos(a), axial = Math.sin(a)
      const dx = trail + d * u
      s.position.push(x + c * dx + h * w, r + d * v, z - h * dx + c * w)
      s.normal.push(c * radial * u + h * axial, radial * v, c * axial - h * radial * u)
      s.color.push(shade, shade, shade)
    }
  }
  stitch(s, start, sides, stride, true)
  b.place([x, 0, z], yaw, () => {
    b.box('iron', [0, 0.078, 0], [0.038, 0.008, 0.037], 0.003, 0.086)
    b.place([trail, r, 0], 0, () => {
      for (const side of [-1, 1]) {
        b.box('iron', [0, 0.018, side * 0.015], [0.02, 0.053, 0.005], 0.002, 0.124)
      }
    }, Math.atan2(trail, 0.042))
  })
}

export function buildWardInstrumentTrolley() {
  const b = new Builder(generator(35))
  const s: Sheet = { position: [], normal: [], color: [], uv: [], index: [] }
  b.sheets.set('iron', s)
  sweep(s, cx, top - 0.038, cz, pressing)
  sweep(s, cx, 0.2, cz, pressing, true)
  for (const post of posts) {
    const x = cx + post.x, z = cz + post.z
    caster(b, s, x, z, post.yaw)
    sweep(s, x, 0, z, upright)
  }
  for (const side of [-1, 1]) {
    const z = cz + side * 0.34
    b.box('iron', [cx, 0.67, z], [0.407, 0.03, 0.043], 0.005, 0.105)
    b.box('iron', [cx, 0.19, z], [0.365, 0.022, 0.025], 0.004, 0.102)
    b.box('iron', [cx + side * 0.183, 0.671, cz], [0.025, 0.025, 0.65], 0.004, 0.071)
  }
  // Aged nickel with a cooler worn edge and dirt collecting near the feet.
  for (let i = 0; i < s.color.length; i += 3) {
    const shade = s.color[i] * Math.min(1, 0.53 + s.position[i + 1] * 1.2)
    s.color[i] = shade
    s.color[i + 1] = shade * 0.954
    s.color[i + 2] = shade * 0.86
  }
  return { position: s.position, normal: s.normal, color: s.color, index: s.index }
}

// Batched walls and floor have building-sized bounds. Probe the triangle
// faces themselves, including support under each offset wheel, in hall space.
export function trolleyBayFree(surfaces: readonly Surface[]) {
  const contacts = posts.map(({ x, z, yaw }) => ({
    x: cx + x + trail * Math.cos(yaw), z: cz + z - trail * Math.sin(yaw), supported: false,
  }))
  let wallNear = false, wallFar = false, entrance = false, rib = false
  for (const { position: p, index } of surfaces) {
    const count = index?.length ?? p.length / 3
    for (let i = 0; i < count; i += 3) {
      const a = 3 * (index ? index[i] : i)
      const b = 3 * (index ? index[i + 1] : i + 1)
      const c = 3 * (index ? index[i + 2] : i + 2)
      const z0 = Math.min(p[a + 2], p[b + 2], p[c + 2]), z1 = Math.max(p[a + 2], p[b + 2], p[c + 2])
      if (z1 < HALL.far - 0.001 || z0 > -6.89) continue
      const x0 = Math.min(p[a], p[b], p[c]), x1 = Math.max(p[a], p[b], p[c])
      if (x1 < cx - halfWidth - 0.01 || x0 > HALL.wall + 0.001) continue
      const y0 = Math.min(p[a + 1], p[b + 1], p[c + 1]), y1 = Math.max(p[a + 1], p[b + 1], p[c + 1])
      if (y0 > top + 0.01 || y1 < -0.001) continue

      function covers(u: number, v: number, x: number, y: number) {
        const edge = (j: number, k: number) =>
          (p[k + u] - p[j + u]) * (y - p[j + v]) - (p[k + v] - p[j + v]) * (x - p[j + u])
        const ab = edge(a, b), bc = edge(b, c), ca = edge(c, a)
        return Math.abs(ab + bc + ca) > 1e-9 &&
          (Math.min(ab, bc, ca) >= -1e-8 || Math.max(ab, bc, ca) <= 1e-8)
      }
      if (y0 >= -0.001 && y1 <= 0.001) {
        for (const foot of contacts) foot.supported ||= covers(0, 2, foot.x, foot.z)
        continue
      }
      // Sample above the dado so its flush back board cannot stand in for plaster.
      if (x0 >= HALL.wall - 0.001 && x1 <= HALL.wall + 0.001) {
        wallNear ||= covers(2, 1, cz + 0.34, 1.5)
        wallFar ||= covers(2, 1, cz - 0.34, 1.5)
      }
      if (z0 >= HALL.far - 0.001 && z1 <= HALL.far + 0.001) entrance ||= covers(0, 1, cx, 1.5)
      if (Math.abs(z0 + 6.9) < 0.001 && Math.abs(z1 + 6.9) < 0.001) rib ||= covers(0, 1, 2.13, 0.5)
      if (x0 > cx + halfWidth + 0.01 || z0 > cz + halfLength + 0.01 || z1 < cz - halfLength - 0.01) continue
      // Loose plaster under the open frame is harmless away from the tyres.
      if (y1 > 0.04 || contacts.some(f => x0 < f.x + 0.03 && x1 > f.x - 0.03 &&
        z0 < f.z + 0.03 && z1 > f.z - 0.03)) return false
    }
  }
  return wallNear && wallFar && entrance && rib && contacts.every(f => f.supported)
}

export function trolleyAttachment<T extends { name: string }>(
  inspect: (hall: T) => Surface[], mount: (hall: T) => () => void,
) {
  return followWard<T>(hall => trolleyBayFree(inspect(hall)) ? mount(hall) : () => {})
}
