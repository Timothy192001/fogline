import { Builder, type Sheet, type Vec } from '../../asylum.ts'
import { beds, screens, tubs } from './plan.ts'

export function sheet(): Sheet {
  return { position: [], uv: [], normal: [], index: [], color: [] }
}

// Rows share vertices. The renderer derives smooth normals on curved parts.
function vertex(s: Sheet, p: Vec, u: number, v: number, rgb: Vec) {
  s.position.push(...p)
  s.uv.push(u, v)
  s.color.push(...rgb)
}
function stitch(s: Sheet, row: number) {
  const i = s.position.length / 3 - 1
  s.index.push(i - row - 1, i - row, i, i - row - 1, i, i - 1)
}

function dormitories(b: Builder, cloth: Sheet, random: () => number) {
  beds.forEach(({ x, z, side }, n) => {
    b.place([x, 0, z], side > 0 ? 0 : Math.PI, () => {
      for (const s of [-1, 1]) {
        b.tube('iron', [-1, 0.44, s * 0.44], [1, 0.44, s * 0.44], 0.035, 0.035, 7)
        const h = s < 0 ? 1.12 : 0.84
        for (const t of [-1, 1]) {
          const foot = s * 1.01, edge = t * 0.45
          b.tube('iron', [foot, 0.045, edge], [foot, h, edge], 0.026)
          b.tube('iron', [foot, 0.08, edge - 0.026], [foot, 0.08, edge + 0.026], 0.074)
          b.tube('iron', [foot, h - 0.02, edge], [foot, h + 0.024, edge], 0.047, 0.012, 8, 2)
          b.tube('iron', [foot, h, edge], [foot, h + 0.12, edge * 0.6], 0.023)
        }
        b.tube('iron', [s * 1.01, h + 0.12, -0.27], [s * 1.01, h + 0.12, 0.27], 0.023)
        b.tube('iron', [s * 1.01, 0.54, -0.45], [s * 1.01, 0.54, 0.45], 0.019)
        for (let j = -2; j <= 2; j++) {
          b.tube('iron', [s * 1.01, 0.54, j * 0.133], [s * 1.01, h + 0.12, j * 0.133], 0.012, 0.012, 6, 2)
        }
      }
      for (let i = -5; i <= 5; i++) b.box('iron', [i * 0.178, 0.425, 0], [0.075, 0.024, 0.88])
      if (n === 1 || n === 6) {
        // Bed-mounted infusion pole, bottle, wire cradle and trailing line.
        b.tube('iron', [-0.95, 0.46, 0.414], [-0.95, 2.14, 0.414], 0.016)
        b.tube('iron', [-0.95, 2.14, 0.414], [-0.69, 2.14, 0.414], 0.012)
        for (const t of [-1, 1]) b.tube('iron', [-0.73, 2.14, 0.414], [-0.73 + t * 0.067, 2, 0.414], 0.005)
        b.tube('paper', [-0.73, 1.77, 0.414], [-0.73, 2, 0.414], 0.058, 0.061, 10, 0.85)
        b.tube('iron', [-0.73, 1.73, 0.414], [-0.73, 1.78, 0.414], 0.016, 0.061)
        b.tube('iron', [-0.73, 1.83, 0.414], [-0.73, 1.9, 0.414], 0.061, 0.061, 10)
        for (let k = 0; k < 12; k++) {
          const path = (t: number): Vec =>
            [-0.73 + t * t * 0.8, 1.73 - 1.04 * t - 0.34 * Math.sin(t * Math.PI), 0.414 + 0.043 * Math.sin(5 * t)]
          b.tube('iron', path(k / 12), path((k + 1) / 12), 0.005, 0.005, 5)
        }
      }
      if (n === 5) return
      b.box('paper', [0, 0.535, 0], [1.96, 0.18, 0.89], 0.055, 0.84)
      b.box('paper', [0, 0.57, 0], [1.96, 0.011, 0.9], 0, 0.44)
      b.place([-0.69, 0.66, 0.04], random() * 0.32, () =>
        b.box('paper', [0, 0, 0], [0.46, 0.16, 0.69], 0.07, 1.35), -0.11)
    })

    // Sagging folded blanket with a pair of woven stripes near the foot.
    if (n === 5 || n === 2) return
    const tint = n % 3 === 0 ? 0.66 : 0.4
    for (let j = 0; j <= 12; j++) for (let i = 0; i <= 14; i++) {
      const u = i / 14, v = (j - 6) / 4
      const hem = Math.max(0, Math.abs(v) - 1)
      const t = (i === 11 || i === 13 ? 1.6 : 1) * tint
      const drop = hem * (0.38 + 0.22 * Math.sin(u * 6 + n))
      vertex(cloth, [x + side * (0.91 - (1 - u) * (1.23 + 0.12 * Math.sin(v + n))),
        0.664 + 0.019 * Math.sin(i * 1.6 + v + n) + random() * 0.014 - drop,
        z + Math.sign(v) * (Math.min(1, Math.abs(v)) * 0.456 + hem * 0.084)],
      u, v, [0.77 * t, t, 0.96 * t])
      if (i && j) stitch(cloth, 15)
    }
  })

  screens.forEach(({ x, z, w }, n) => {
    const start = x - w / 2
    b.tube('iron', [start, 2.61, z], [start + w, 2.61, z], 0.021)
    for (const offset of [0.11, w - 0.11]) {
      b.tube('iron', [start + offset, 2.61, z], [start + offset, 3.45, z], 0.013)
    }
    // Missing strips split the silhouette. The low edge is frayed at every pleat.
    for (let i = 0; i <= 48; i++) {
      const u = i / 48, split = i === 16 || i === 33
      const hem = 0.18 + random() * 0.18 + (split ? 1.16 : 0.25 * Math.sin(u * 6 + n) ** 2)
      if (i % 6 === 3) b.tube('iron', [start + w * u, 2.53, z], [start + w * u, 2.62, z], 0.012)
      for (let j = 0; j <= 6; j++) {
        const v = j / 6, fold = Math.cos(u * Math.PI * 16 + 0.8 * v)
        const t = (0.85 + 0.2 * fold) * (j === 6 ? 0.46 : 1)
        vertex(cloth, [start + u * w, 2.54 - (2.54 - hem) * v, z + 0.058 * fold + 0.02 * Math.sin(5 * v + n)],
          u * w, 2.5 * v, [t * 0.64, t * 0.95, t])
        if (i && j && !(split && j > 2)) stitch(cloth, 7)
      }
    }
  })
}

function baths(b: Builder, enamel: Sheet) {
  // Rolled lip, worn tide line and dished interior, all one continuous shell.
  const profile = [
    [0.14, 0.85, 0.35, 0.3], [0.22, 0.95, 0.4, 0.62], [0.7, 1.04, 0.48, 0.86],
    [0.72, 1.105, 0.51, 0.56], [0.765, 1.105, 0.51, 1.2], [0.785, 1.06, 0.47, 1.35],
    [0.762, 0.99, 0.421, 1], [0.53, 0.92, 0.385, 0.84], [0.5, 0.91, 0.38, 0.38],
    [0.46, 0.896, 0.37, 0.66], [0.3, 0.78, 0.32, 0.48], [0.27, 0.68, 0.28, 0.42],
  ]
  for (const { x, z } of tubs) {
    profile.forEach(([y, a, c, tone], row) => {
      for (let i = 0; i <= 32; i++) {
        const angle = i * Math.PI / 16
        const oval = (t: number) => Math.sign(t) * Math.pow(Math.abs(t), 0.71)
        const u = a * oval(Math.cos(angle)), v = -c * oval(Math.sin(angle))
        vertex(enamel, [x + u, y, z + v], i / 6, row * 0.11, [tone, tone, 0.9 * tone])
        if (i && row) stitch(enamel, 33)
      }
    })
    const end = enamel.position.length / 3
    for (let i = end - 32; i < end - 2; i++) enamel.index.push(end - 33, i, i + 1)
    for (const side of [-1, 1]) {
      for (const dir of [-1, 1]) b.tube('iron', [x + side * 0.72, 0, z + dir * 0.3],
        [x + side * 0.65, 0.22, z + dir * 0.24], 0.045, 0.079)
      const v = z + side * 0.164
      b.tube('iron', [0.425, 0, v], [0.425, 1.1, v], 0.029)
      b.tube('iron', [0.425, 1.06, v], [0.58, 1.06, v], 0.04, 0.024)
      for (const h of [-1, 1]) b.tube('iron', [0.58, 0.99, v - h * 0.07], [0.58, 1.13, v + h * 0.07], 0.012)
    }
    b.tube('iron', [0.425, 0.98, z - 0.18], [0.425, 0.98, z + 0.18], 0.04)
    b.tube('iron', [0.425, 0.98, z], [0.95, 0.98, z], 0.034)
    b.tube('iron', [0.94, 0.99, z], [0.94, 0.887, z], 0.033, 0.046)
    b.tube('iron', [x - 0.44, 0.27, z], [x - 0.44, 0.281, z], 0.066, 0.06, 12)
    if (z === 4) {
      // Extend under the bowl wall without breaking through the outside.
      const glass = b.sheets.get('glass')!
      const base = glass.position.length / 3
      for (let i = 0; i < 32; i++) {
        const a = i * Math.PI / 16
        const u = Math.cos(a), v = -Math.sin(a)
        glass.position.push(x + 0.89 * Math.sign(u) * Math.abs(u) ** 0.71, 0.402,
          z + 0.365 * Math.sign(v) * Math.abs(v) ** 0.71)
        glass.color.push(1.38, 1.65, 1.45)
        glass.normal.push(0, 1, 0)
        glass.uv.push(u, v)
        if (i >= 2) glass.index.push(base, base + i - 1, base + i)
      }
    }
    // Slotted cast-iron floor drains in the wet aisle.
    b.box('iron', [3.29, 0.004, z], [0.247, 0.008, 0.247], 0, 1.65)
    for (let i = -3; i <= 3; i++) b.box('glass', [3.29, 0.009, z + 0.029 * i], [0.173, 0.003, 0.016])
  }
  for (const y of [2.57, 2.73]) {
    b.tube('iron', [0.3, y, 0.2], [0.3, y, 7.9], 0.045)
    for (const z of [1, 3, 5, 7]) b.tube('iron', [0.3, y, z], [0.3, y, z + 0.075], 0.057)
  }
}

function isolation(cloth: Sheet, random: () => number) {
  // Five rows of individually tufted vinyl pads with recessed centres.
  function run(x: number, z: number, dx: number, dz: number, count: number) {
    const length = Math.hypot(dx, dz)
    for (let i = 0; i < count; i++) for (let j = 0; j < 5; j++) {
      const shade = 0.75 + random() * 0.3
      for (let r = 0; r <= 4; r++) for (let c = 0; c <= 4; c++) {
        const t = (i + c / 4) / count
        const seam = r === 0 || c === 0 || c === 4 || r === 4
        const stud = c === 2 && r === 2
        const d = (seam ? 0.009 : stud ? 0.04 : 0.096) / length
        const k = shade * (seam ? 0.34 : stud ? 0.5 : 1)
        vertex(cloth, [x + t * dx - dz * d, (j + r / 4) * 0.56, z + t * dz + dx * d],
          t * length, (j + r / 4) * 0.56, [k, k * 0.96, k * 0.85])
        if (r && c) stitch(cloth, 5)
      }
    }
  }
  run(0.2, 8.1, 4.7, 0, 8)
  run(4.9, 15.8, -4.7, 0, 8)
  run(0.2, 15.8, 0, -7.7, 13)
  run(4.9, 8.1, 0, 1.08, 2)
  run(4.9, 10.82, 0, 4.98, 9)
}

export function fixtures(b: Builder, random: () => number) {
  const cloth = sheet(), enamel = sheet()
  dormitories(b, cloth, random)
  isolation(cloth, random)
  baths(b, enamel)
  return { cloth, enamel }
}
