import { Builder, generator, type Vec } from '../../asylum.ts'
import { sconceGeometry } from '../../sconce.ts'
import { cabinets, desks, panels, span, walls } from './plan.ts'
import { fixtures, sheet } from './fixtures.ts'

const pi = Math.PI
export const lamps: Vec[] = [
  [13.66, 1.56, 3.39], [6.53, 2.12, 0.51], [9.94, 2.18, 15.49],
  [16.48, 2.18, 15.49], [2.94, 2.12, 7.58],
]
export const labels = ['NURSES', 'WARD  01', 'WARD  02', 'HYDROTHERAPY', 'ISOLATION']
export function westModel() {
  const random = generator(3119)
  const b = new Builder(random)
  const signs = sheet()
  function sign(text: string, x: number, y: number, z: number, yaw: number) {
    const c = Math.cos(yaw), s = Math.sin(yaw), i = signs.position.length / 3
    const row = labels.indexOf(text)
    b.place([x, y, z], yaw, () => b.box('iron', [0, 0, 0], [1.32, 0.297, 0.057], 0.012, 1.9))
    for (const v of [0, 1]) for (const u of [0, 1]) {
      const t = (u - 0.5) * 1.28
      signs.position.push(x + c * t + s * 0.03, y + (v - 0.5) * 0.25, z - s * t + c * 0.03)
      signs.normal.push(s, 0, c)
      signs.color.push(1, 1, 1)
      signs.uv.push(u, 1 - (row + 1 - v) / labels.length)
    }
    signs.index.push(i, i + 1, i + 2, i + 2, i + 1, i + 3)
  }

  b.box('floor', [9, -0.045, 8], [18, 0.09, 16])
  b.box('ceiling', [9, 3.45, 8], [18, 0.1, 16])
  for (const { x, z, w, d } of panels) {
    b.box('wall', [x, 1.7, z], [w, 3.4, d])
    const side = w < d, width = Math.max(w, d)
    for (const dir of [-1, 1]) {
      const u = side ? x + dir * 0.1 : x, v = side ? z : z + dir * 0.1
      if (u <= 0 || u >= 18 || v <= 0 || v >= 16) continue
      b.place([u, 0, v], side ? dir * pi / 2 : dir < 0 ? pi : 0, () => {
        if (u < 5 && v < 8) {
          // Smaller tiles on the bathhouse side only.
          const tile = b.sheets.get('floor')!
          const start = tile.uv.length
          b.box('floor', [0, 1.18, 0.013], [width, 2.36, 0.026], 0, 1.45)
          for (let i = start; i < tile.uv.length; i += 2) {
            tile.uv[i] *= 1.6
            tile.uv[i + 1] *= 3.2
          }
          for (const y of [0.13, 1.5, 2.37]) b.box('iron', [0, y, 0.029], [width, 0.05, 0.02])
          return
        }
        if (u < 5 && v > 8) return
        b.box('wood', [0, 0.54, 0.017], [width, 1.08, 0.034], 0, 0.7)
        const n = Math.ceil(width / 0.84)
        for (let j = 0; j < n; j++) {
          const at = width * ((j + 0.5) / n - 0.5)
          b.box('wood', [at, 0.56, 0.041], [width / n - 0.1, 0.77, 0.027], 0, 1.6)
        }
        for (const y of [0.07, 1, 1.079, 3.28]) {
          b.box('wood', [0, y, 0.037], [width, y === 0.07 ? 0.14 : 0.066, 0.074], 0, y === 1.079 ? 2 : 1)
        }
      })
    }
  }
  for (const wall of walls) for (const door of wall.doors) {
    const r = door.width / 2
    const { x, z, w, d } = span(wall, door.at - r, door.at + r)
    b.box('wall', [x, 2.97, z], [w, 0.86, d])
    const outer = x > 17.8
    b.place([x, 0, z], wall.alongZ ? pi / 2 : 0, () => {
      for (const side of [-1, 1]) {
        b.box('wood', [side * r, 1.26, outer ? -0.04 : 0], [0.145, 2.52, outer ? 0.273 : 0.34], 0.009, 1.8)
        b.box('iron', [side * r, 0.18, outer ? -0.04 : 0], [0.157, 0.36, outer ? 0.28 : 0.35])
      }
      b.box('wood', [0, 2.525, outer ? -0.04 : 0], [r * 2 + 0.27, 0.16, outer ? 0.28 : 0.34], 0.012, 1.7)
      b.box('iron', [0, 0.008, 0], [r * 2, 0.016, 0.2], 0, 1.5)
    })
    if (door.sign) sign(door.sign, x + (wall.alongZ ? 0.13 : 0), 2.84,
      z - (wall.alongZ ? 0 : 0.13), wall.alongZ ? pi / 2 : pi)
  }

  function windowFrame(x: number, z: number, yaw: number) {
    b.place([x, 1.12, z], yaw, () => {
      b.box('glass', [0, 0.96, 0.025], [1.49, 1.89, 0.045])
      for (const u of [-0.76, 0, 0.76]) b.box('wood', [u, 0.96, 0.063], [0.078, 1.96, 0.12], 0, 1.6)
      for (const y of [0.04, 0.93, 1.88]) b.box('wood', [0, y, 0.057], [1.61, 0.078, 0.139])
      for (let i = -4; i <= 4; i++) {
        b.tube('iron', [0.163 * i, 0.03, 0.15], [0.163 * i, 1.91, 0.15], 0.016, 0.016, 6)
      }
      b.box('wood', [0, 0.025, 0.11], [1.79, 0.09, 0.22], 0.01, 2.2)
    })
  }
  for (const x of [8.2, 14.8]) windowFrame(x, 15.8, pi)
  windowFrame(14.2, 0.2, 0)
  windowFrame(2.61, 0.2, 0)
  windowFrame(17.8, 5.84, -pi / 2)

  for (const { x, z, w, d } of desks) {
    b.box('wood', [x, 0.49, z], [w - 0.08, 0.98, d - 0.08], 0, 1.7)
    b.box('wood', [x, 1.014, z], [w, 0.068, d], 0.013, 2.1)
    b.box('iron', [x, 0.07, z], [w - 0.04, 0.14, d - 0.03])
    const side = w < d
    b.place([x, 0, z], side ? pi / 2 : z < 4 ? pi : 0, () => {
      const n = side ? 3 : 7, size = Math.max(w, d) / n
      for (let j = 0; j < n; j++) {
        const u = (j + 0.5 - n / 2) * size
        b.box('wood', [u, 0.55, 0.306], [size - 0.071, 0.675, 0.023], 0, 0.62)
        b.box('wood', [u, 0.55, 0.32], [size - 0.12, 0.61, 0.02], 0, 1.55)
      }
    })
  }
  // Open service grille with a pass-through below the bars.
  for (const z of [2.99, 5.26]) {
    b.box('wood', [11.6, 2.42, z], [5.04, 0.18, 0.136], 0.012, 2)
    for (const x of [9.2, 10.86, 12.49, 14]) {
      b.box('wood', [x, 1.72, z], [0.108, 1.455, 0.129], 0.008, 1.8)
      b.box('wood', [x, 2.29, z], [0.18, 0.13, 0.174])
    }
    b.box('iron', [11.6, 1.65, z], [4.78, 0.042, 0.05])
    for (let i = 1; i < 30; i++) {
      b.tube('iron', [9.2 + i * 0.16, 1.65, z], [9.2 + i * 0.16, 2.37, z], 0.012, 0.012, 6, 1.55)
    }
  }
  b.box('wood', [14, 2.42, 4.125], [0.16, 0.18, 2.27], 0.012)
  sign('NURSES', 14.1, 2.43, 4.125, pi / 2)
  sign('NURSES', 11.67, 2.43, 2.89, pi)

  // Stopped clock over the grille. Dark spun case with inset ivory dial.
  b.place([13.995, 2.91, 4.125], pi / 2, () => {
    b.tube('iron', [0, 0, -0.06], [0, 0, 0.082], 0.314, 0.31, 32)
    b.tube('iron', [0, 0, 0.082], [0, 0, 0.09], 0.31, 0.273, 32, 2.4)
    b.tube('paper', [0, 0, 0.077], [0, 0, 0.079], 0.286, 0, 32)
    b.box('wood', [0, -0.35, -0.032], [0.123, 0.15, 0.098])
    for (let i = 0; i < 12; i++) {
      b.place([0, 0, 0], 0, () =>
        b.box('iron', [0, 0.224, 0.082], [i % 3 ? 0.014 : 0.027, 0.052, 0.005]), i * pi / 6)
    }
    for (const [angle, length] of [[-0.89, 0.127], [2.44, 0.19]]) {
      b.place([0, 0, 0], 0, () => b.box('iron', [0, length / 2, 0.085], [0.016, length, 0.008]), angle)
    }
  })

  // Old ward call annunciator inside the service window.
  b.place([13.62, 1.048, 4.45], pi / 2, () => {
    b.box('wood', [0, 0.192, 0], [0.78, 0.384, 0.235], 0.018, 2)
    b.box('iron', [0, 0.2, 0.118], [0.69, 0.307, 0.018])
    for (let i = 0; i < 6; i++) {
      const u = (i - 2.5) * 0.105
      b.box('paper', [u, 0.194, 0.13], [0.071, 0.035, 0.01], 0, 1.2)
      b.tube('iron', [u, 0.106, 0.135], [u, 0.106, 0.202], 0.028, 0.014)
      b.tube(i === 4 ? 'paper' : 'glass', [u, 0.281, 0.13], [u, 0.281, 0.165], 0.038, 0.008)
    }
  })
  for (const { x, z, w, d } of cabinets) {
    const width = Math.max(w, d)
    b.place([x, 0, z], w > d ? 0 : pi / 2, () => {
      b.box('wood', [0, 1.11, 0], [width, 2.22, 0.47])
      b.box('wood', [0, 2.22, 0], [width + 0.07, 0.088, 0.56], 0, 2.4)
      const n = Math.round(width / 0.52), size = width / n
      for (let j = 0; j < n; j++) for (let r = 0; r < 6; r++) {
        const u = (j + 0.5 - n / 2) * size, y = 0.24 + r * 0.344, v = random() > 0.92 ? 0.315 : 0.23
        b.box('wood', [u, y, v], [size - 0.021, 0.324, 0.126], 0, 1.7)
        b.box('iron', [u, y, v + 0.072], [0.183, 0.1, 0.028], 0, 2)
        b.box('paper', [u, y + 0.01, v + 0.087], [0.145, 0.047, 0.004], 0, random() + 0.6)
        b.box('iron', [u, y - 0.05, v + 0.1], [0.165, 0.023, 0.06])
      }
    })
  }

  // Clipboards, patient charts and files blown off both counters.
  for (let i = 0; i < 58; i++) {
    const top = i < 16
    const x = top ? 9.49 + 3.59 * random() : 6.6 + 9 * random()
    const z = top ? i % 2 ? 3 : 5.22 : i % 2 ? 1.27 + random() : 5.85 + 1.72 * random()
    b.place([x, (top ? 1.049 : 0.001) + i * 0.00021, z], random() * 3, () => {
      if (i % 4 === 0) b.box('wood', [0, 0.002, 0], [0.275, 0.004, 0.366], 0, 4)
      b.box('paper', [0, 0.005, 0], [0.224, 0.003, 0.302], 0, 0.68 + random() * 0.84)
      for (let j = 0; j < 4; j++)
        b.box('iron', [0, 0.007, -0.115 + j * 0.038], [j ? 0.175 : 0.114, 0.001, j ? 0.004 : 0.014])
    })
  }
  for (let i = 0; i < 16; i++) {
    const h = 0.216 + random() * 0.105
    b.box('wood', [10 + i * 0.049, 1.048 + h / 2, 5.3], [0.046, h, 0.21], 0, 0.7 + random() * 3)
    b.box('paper', [10 + i * 0.049, 1.14, 5.406], [0.033, 0.052, 0.003])
  }

  const shades = sheet(), shade = sconceGeometry()
  lamps.forEach(([x, y, z], i) => {
    const k = shades.position.length / 3
    for (let j = 0; j < shade.position.length; j += 3) {
      shades.position.push(x + 1.42 * shade.position[j], y + 1.4 * shade.position[j + 1], z + 1.42 * shade.position[j + 2])
      shades.color.push(shade.color[j], shade.color[j + 1], shade.color[j + 2])
    }
    for (const j of shade.index) shades.index.push(k + j)
    const base = i ? y - 0.29 : 1.05
    b.tube('iron', [x, base, z], [x, base + 0.057, z], 0.131, 0.055, 12, 2)
    b.tube('iron', [x, base, z], [x, y - 0.089, z], 0.028, 0.02, 10, 2)
    if (i) b.tube('iron', [x, base, z], [x, base, z + (i === 1 ? -0.32 : 0.32)], 0.03)
  })
  const { cloth, enamel } = fixtures(b, random)
  return { sheets: b.sheets, signs, shades, cloth, enamel }
}
