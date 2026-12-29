import { Builder, generator, type Surface } from '../../asylum.ts'
import { anchors, type Area } from './plan.ts'

// Compact ends for a build missing one or more optional wings. Never attach
// these to the area registry or compete with a registered room. The same
// local coordinates (across, up, distance from door) drive solids and art.
export function annex(id: string) {
  const entry = anchors[id]
  const cellar = id === 'basement', garden = id === 'courtyard'
  const half = garden ? 4.8 : 3.6, length = cellar ? 15 : garden ? 14 : 10
  const drop = cellar ? -3.6 : 0
  const solids: number[][] = []
  const random = generator(852)
  const b = new Builder(random)
  const box = (mat: Surface, x: number, y: number, d: number, w: number, h: number, depth: number,
    solid = false, bevel = 0, tint = 1) => {
    b.box(mat, [x, y, -d], [w, h, depth], bevel, tint)
    if (solid) solids.push([x, d, w / 2, depth / 2])
  }
  function bar(x: number, y: number, d: number, x1: number, y1: number, d1: number, r: number) {
    b.tube('iron', [x, y, -d], [x1, y1, -d1], r, r, 7)
  }

  b.place([entry.x, entry.y, entry.z], Math.atan2(-entry.dx, -entry.dz), () => {
    const start = cellar ? 7 : 0
    if (cellar) {
      box('floor', 0, -0.09, 0.5, 2.2, 0.18, 1)
      for (let i = 0; i < 20; i++) {
        box('floor', 0, -(i + 1) * 0.18 - 0.11, 1.15 + i * 0.3, 2.2, 0.22, 0.3)
        box('iron', 0, -(i + 1) * 0.18 - 0.015, 1 + i * 0.3, 2.2, 0.035, 0.04)
      }
      for (const s of [-1, 1]) {
        box('wall', s * 1.16, -0.4, 3.5, 0.12, 6.8, 7)
        bar(s * 0.98, 0.95, 1, s * 0.98, -2.65, 7, 0.043)
        for (let j = 0; j < 6; j++)
          bar(s * 0.98, 0.95 - j * 0.6, 1 + j, s * 0.98, -0.2 - j * 0.6, 1 + j, 0.023)
      }
      b.place([0, 1.32, -4], Math.PI / 2, () =>
        b.box('wall', [0, 0, 0], [7.02, 0.18, 2.2]), -Math.atan(0.6))
      box('wall', 0, 3.12, 0.5, 2.2, 0.18, 1)
    }
    const run = length - start, mid = start + run / 2
    box('floor', 0, drop - 0.09, mid, 2 * half, 0.18, run, false, 0, garden ? 0.48 : 1)
    if (!garden) box('wall', 0, drop + 3.14, mid, 2 * half, 0.16, run)
    for (const s of [-1, 1]) {
      box('wall', s * (half + 0.06), drop + 1.55, mid, 0.12, 3.1, run)
      const aperture = cellar ? 1.1 : entry.half
      box('wall', s * (half + aperture) / 2, drop + 1.55, start + 0.06, half - aperture, 3.1, 0.12, true)
      for (const h of [0.08, 1.08, 2.92])
        box('wood', s * (half - 0.055), drop + h, mid, 0.115, 0.125, run, false, 0.012)
      for (let d = start + 1.5; d < length; d += 3) {
        box('wood', s * (half - 0.075), drop + 1.5, d, 0.16, 3, 0.14, false, 0.01)
        if (garden || cellar) continue
        box('glass', s * (half - 0.03), 1.98, d, 0.065, 1.51, 1.35)
        for (let n = -3; n <= 3; n++) box('iron', s * (half - 0.1), 1.98, d + n * 0.2, 0.05, 1.54, 0.033)
        for (const h of [1.2, 2.77]) box('wood', s * (half - 0.11), h, d, 0.22, 0.087, 1.6)
      }
    }
    if (!cellar) box('wall', 0, 2.67, 0.06, 1.6, 0.86, 0.12)
    if (!garden) box('wall', 0, drop + 1.55, length + 0.06, 2 * half, 3.1, 0.12)

    if (garden) {
      for (const s of [-1, 1]) {
        box('wall', s * (half + 1.6) / 2, 1.55, length, half - 1.6, 3.1, 0.2)
        box('wall', s * 1.73, 1.8, length - 0.1, 0.55, 3.6, 0.55, true)
        box('iron', s * 0.74, 0.4, length, 1.46, 0.8, 0.12)
        for (const y of [0.8, 1.38, 2.4]) box('iron', s * 0.74, y, length, 1.5, 0.082, 0.12)
        for (let i = 0; i < 10; i++) {
          const h = 3.2 - 0.45 * Math.sin(i * 0.3)
          box('iron', s * (0.05 + i * 0.15), h / 2, length, 0.045, h, 0.052)
        }
        for (const d of [3.4, 9.3]) {
          const x = s * 2.85
          box('wall', x, 0.22, d, 2.2, 0.44, 3.7, true, 0.032, 0.6)
          box('wood', x, 0.45, d, 2, 0.05, 3.5, false, 0, 0.4)
          b.tube('wood', [x, 0.45, -d], [x + 0.12, 4, -d], 0.24, 0.06, 8)
          for (let i = 0; i < 13; i++) {
            const h = 1.5 + random() * 2, u = x + random() * 3 - 1.5, v = -d + random() * 2 - 1
            b.tube('wood', [x + 0.07, h, -d], [u, h + 0.86, v], 0.08, 0.035, 6)
            b.tube('wood', [u, h + 0.86, v], [u + random() - 0.5, h + 1.65, v - 0.42], 0.036, 0.006, 5)
          }
        }
      }
    } else if (cellar) {
      for (const s of [-1, 1]) {
        for (const d of [9, 12.8]) {
          const x = s * 2.22
          box('iron', x, -3.44, d, 1.85, 0.32, 1.85, true)
          b.tube('iron', [x, -3.35, -d], [x, -1, -d], 0.84, 0.84, 16)
          for (const y of [-3.3, -2.94, -1.38, -1.03])
            b.tube('iron', [x, y, -d], [x, y + 0.08, -d], 0.9, 0.9, 16, 1.9)
          bar(x, -1, d, x, -0.78, d, 0.15)
          bar(x, -0.78, d, s * 0.76, -0.78, d, 0.15)
        }
        bar(s * 0.76, -0.78, start, s * 0.76, -0.78, length, 0.15)
      }
    } else {
      for (const s of [-1, 1]) for (const d of [2.4, 5.2, 8.55]) {
        const x = s * 2.24
        if (id === 'upper-ward') {
          box('wood', x, 1.06, d, 2.12, 2.12, 0.58, true, 0.025, 0.55)
          for (let i = -2; i <= 2; i++) for (let j = 0; j < 6; j++) {
            const y = 0.22 + j * 0.335, front = d - 0.31 - (random() < 0.1 ? 0.12 : 0)
            box('wood', x + 0.4 * i, y, front, 0.385, 0.318, 0.26, false, 0.008)
            box('paper', x + 0.4 * i, y + 0.04, front - 0.132, 0.16, 0.068, 0.006)
            box('iron', x + 0.4 * i, y - 0.04, front - 0.16, 0.13, 0.028, 0.06)
          }
        } else {
          box('iron', x, 0.52, d, 2.15, 0.14, 0.94, true)
          box('paper', x, 0.67, d, 2, 0.19, 0.88, false, 0.07)
          box('paper', x + s * 0.73, 0.8, d, 0.43, 0.13, 0.68, false, 0.06)
          for (const end of [-1, 1]) {
            const u = x + end * 1.05
            for (const sign of [-1, 1]) bar(u, 0, d + sign * 0.45, u, 1.11, d + sign * 0.45, 0.032)
            bar(u, 1.11, d - 0.45, u, 1.11, d + 0.45, 0.033)
            for (let i = -2; i <= 2; i++) bar(u, 0.56, d + i * 0.15, u, 1.11, d + i * 0.15, 0.015)
          }
        }
      }
    }
    for (let i = 0; i < 27; i++) b.place([random() * 2 - 1, drop + 0.003 + i * 0.0003, -start - 1 - random() * (run - 2)],
      random() * 6, () => b.box('paper', [0, 0, 0], [0.2, 0.002, 0.28], 0, 0.5 + random()))
  })

  const area: Area = {
    entrances: id === 'upper-ward'
      ? [entry, { x: entry.x + half, y: entry.y, z: entry.z - 7 }]
      : [entry],
    floorAt(x, _, z) {
      const d = (x - entry.x) * entry.dx + (z - entry.z) * entry.dz
      const u = Math.abs((x - entry.x) * entry.dz - (z - entry.z) * entry.dx)
      if (d < 0 || d > length || u > (cellar && d < 7 ? 1.1 : half)) return
      return entry.y + (cellar ? -Math.max(0, Math.min(3.6, (d - 1) * 0.6)) : 0)
    },
    isClear(x, y, z, radius) {
      const d = (x - entry.x) * entry.dx + (z - entry.z) * entry.dz
      const u = -(x - entry.x) * entry.dz + (z - entry.z) * entry.dx
      if (d > length - radius - 0.12 || Math.abs(u) > (cellar && d < 7 ? 0.94 : half - 0.15) - radius ||
          d < radius + 0.12 && Math.abs(u) > entry.half - radius || this.floorAt(x, y, z) == null) return false
      for (const [cx, cd, w, l] of solids) {
        if (Math.abs(u - cx) < w + radius && Math.abs(d - cd) < l + radius) return false
      }
      return true
    },
  }
  return { area, sheets: b.sheets }
}
