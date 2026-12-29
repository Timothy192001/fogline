import { Builder, type Surface, type Vec } from '../../asylum.ts'
import { furniture, type Run } from './layout.ts'

const turn = Math.PI / 2

// The bulb shines through the middle of the fabric. Dim the hems and
// vertical seams in the same emissive batch as the meter faces.
export function lampshade(lit: Builder, [x, y, z]: Vec, bottom: number, top: number) {
  const sides = 32
  const bands = [0, 0.1, 0.48, 0.9, 1]
  const light = [0.38, 1.15, 2.6, 1.08, 0.34]
  const radius = (t: number) => bottom + t * (top - bottom)
  for (let i = 1; i < bands.length; i++) {
    const a = bands[i - 1], b = bands[i]
    lit.tube('paper', [x, y + a * 0.23, z], [x, y + b * 0.23, z], radius(a), radius(b), sides)
    const colors = lit.sheets.get('paper')!.color
    // Builder.tube emits one pair of vertices per angle, including the seam.
    const start = colors.length - (sides + 1) * 6
    for (let j = 0; j <= sides; j++) {
      const seam = j % 4 === 0 ? 0.58 : 1
      const k = start + j * 6
      colors.fill(seam * light[i - 1], k, k + 3)
      colors.fill(seam * light[i], k + 3, k + 6)
    }
  }
}

// Use a separate batch for the lamp filaments, meter faces and small bulbs.
export function dressRooms(b: Builder, lit: Builder, random: () => number) {
  function at(rect: Run, yaw: number, draw: () => void) {
    const pos: Vec = [(rect[0] + rect[1]) / 2, 0, (rect[2] + rect[3]) / 2]
    b.place(pos, yaw, () => lit.place(pos, yaw, draw))
  }
  function box(surface: Surface, x: number, y: number, z: number, w: number, h: number, d: number, tone = 1, edge = 0) {
    b.box(surface, [x, y, z], [w, h, d], edge, tone)
  }
  function pipe(x: number, y: number, z: number, top: number, r: number, tone = 1) {
    b.tube('iron', [x, y, z], [x, top, z], r, r, 10, tone)
  }
  function cable(points: Vec[], radius = 0.014) {
    for (let i = 1; i < points.length; i++) b.tube('iron', points[i - 1], points[i], radius, radius, 6, 0.32)
  }
  function vial(x: number, y: number, z: number, size: number) {
    const r = size * 0.21
    b.tube('glass', [x, y, z], [x, y + size * 0.74, z], r)
    b.tube('paper', [x, y + size * 0.17, z], [x, y + size * 0.55, z], r + 0.001, r + 0.001, 8, 0.6)
    b.tube('glass', [x, y + size * 0.74, z], [x, y + size * 0.87, z], r, r * 0.48)
    box('iron', x, y + size * 0.93, z, r, size * 0.14, r, 2)
  }
  function page(x: number, y: number, z: number) {
    b.place([x, y, z], random() * 3, () => {
      box('paper', 0, 0, 0, 0.21, 0.002, 0.29, 0.52 + random() * 0.7)
      box('iron', -0.025, 0.0013, -0.105, 0.117, 0.001, 0.012)
      for (let i = 0; i < 6; i++) box('iron', 0, 0.0013, -0.065 + i * 0.021, 0.16, 0.001, 0.003, 2)
    })
  }

  at(furniture.exam, 0, () => {
    for (const x of [-0.91, 0.91]) for (const z of [-0.36, 0.36]) {
      pipe(x, 0.08, z, 0.83, 0.034, 2.4)
      b.tube('iron', [x, 0.07, z - 0.03], [x, 0.07, z + 0.03], 0.07)
      box('iron', x, 0.07, z, 0.09, 0.09, 0.055)
    }
    for (const z of [-0.36, 0.36]) {
      box('iron', 0, 0.32, z, 1.85, 0.03, 0.03)
      box('iron', 0, 0.76, z, 2.28, 0.09, 0.04, 2)
    }
    box('iron', 0.37, 0.81, 0, 1.57, 0.06, 0.91, 2)
    box('paper', 0.37, 0.89, 0, 1.55, 0.13, 0.88, 0.53, 0.046)
    b.place([-0.74, 1.07, 0], 0, () => {
      box('iron', 0, -0.09, 0, 0.8, 0.06, 0.91, 2)
      box('paper', 0, 0, 0, 0.8, 0.13, 0.89, 0.5, 0.052)
      box('paper', -0.18, 0.13, 0.04, 0.37, 0.15, 0.62, 1, 0.067)
    }, -0.53)
    for (const x of [-0.16, 0.81]) {
      box('wood', x, 0.963, 0, 0.075, 0.014, 0.9)
      box('iron', x, 0.87, 0.451, 0.09, 0.12, 0.023, 2)
    }
    // Two articulated arms support the enameled reflector and its ring of lenses.
    pipe(-1.17, 0.1, -0.31, 1.91, 0.032, 3)
    for (const z of [-0.34, -0.28]) {
      b.tube('iron', [-1.17, 1.88, z], [-0.56, 2.32, z], 0.026, 0.026, 8, 2)
      b.tube('iron', [-0.56, 2.32, z], [0.02, 2.03, z + 0.31], 0.023, 0.023, 8, 2)
    }
    b.place([0.02, 2.04, 0], 0, () => {
      b.tube('paper', [0, -0.19, 0], [0, 0, 0], 0.31, 0.085, 20, 0.7)
      b.tube('iron', [0, -0.225, 0], [0, -0.19, 0], 0.316, 0.316, 20, 2)
      b.tube('iron', [0, -0.205, 0], [0, -0.21, 0], 0.31, 0.001, 20)
      for (let i = 0; i < 7; i++) {
        const x = Math.cos(i * 0.898) * 0.19, z = Math.sin(i * 0.898) * 0.19
        b.tube('paper', [x, -0.207, z], [x, -0.25, z], 0.075, 0.009, 10, 1.6)
      }
    }, 0.37)
  })
  at(furniture.trolley, 0, () => {
    for (const x of [-0.31, 0.31]) for (const z of [-0.55, 0.55]) pipe(x, 0, z, 1, 0.02)
    for (const y of [0.17, 0.88]) {
      box('iron', 0, y, 0, 0.72, 0.043, 1.22, 3)
      for (const x of [-0.35, 0.35]) box('iron', x, y + 0.04, 0, 0.02, 0.08, 1.22, 2)
      for (let i = 0; i < 9; i++) vial(random() * 0.46 - 0.23, y + 0.022, i * 0.115 - 0.46, 0.1 + random() * 0.21)
    }
  })
  at(furniture.screen, 0, () => {
    for (const x of [-1.04, 1.04]) pipe(x, 0, 0, 1.98, 0.028)
    box('iron', 0, 1.97, 0, 2.1, 0.033, 0.033)
    for (let i = 0; i < 24; i++) b.place([i * 0.085 - 0.98, 1.135, 0], i % 2 ? 0.52 : -0.52,
      () => box('wall', 0, 0, 0, 0.101, 1.58 + random() * 0.072, 0.012, 0.67))
  })

  at(furniture.chair, turn, () => {
    pipe(0, 0.02, 0, 0.12, 0.48)
    pipe(0, 0.12, 0, 0.48, 0.16, 3)
    box('iron', 0, 0.112, 0, 0.66, 0.02, 0.66)
    box('wood', 0, 0.49, 0, 0.79, 0.13, 0.76, 2, 0.025)
    box('iron', 0, 0.615, 0, 0.72, 0.16, 0.72, 0.55, 0.062)
    for (const x of [-0.43, 0.43]) {
      pipe(x, 0.45, 0.21, 0.85, 0.034, 2)
      box('wood', x, 0.85, 0, 0.16, 0.08, 0.89, 2, 0.02)
      for (const z of [0.12, 0.27]) box('iron', x, 0.87, z, 0.18, 0.11, 0.058, 2)
      box('iron', x, 1.01, -0.38, 0.054, 1.14, 0.06)
      b.tube('iron', [x, 0.5, 0.29], [x, 0.19, 0.69], 0.035)
    }
    box('wood', 0, 0.19, 0.7, 0.94, 0.05, 0.35)
    box('wood', 0, 1.07, -0.39, 0.85, 0.94, 0.094, 2, 0.023)
    box('iron', 0, 1.06, -0.305, 0.72, 0.8, 0.14, 0.5, 0.057)
    box('wood', 0, 1.17, -0.224, 0.78, 0.11, 0.025, 1.8)
    box('iron', 0, 1.66, -0.39, 0.06, 0.36, 0.06, 3)
    box('iron', 0, 1.75, -0.295, 0.41, 0.31, 0.23, 0.6, 0.077)
    for (const x of [-0.23, 0.23]) {
      b.tube('iron', [x, 1.74, -0.34], [x, 1.74, -0.08], 0.085, 0.115, 12, 3)
      cable([[x, 1.75, -0.36], [x, 1.9, -0.57], [x, 1.52, -0.74], [x, 0.31, -0.86],
        [x, 0.027, -1.09], [x + 0.4, 0.021, -1.43], [x + 0.4, 0.23, -1.97]])
    }
  })
  at(furniture.machine, turn, () => {
    box('iron', 0, 0.86, 0, 2.28, 1.72, 0.81, 0.8, 0.05)
    for (const x of [-0.72, 0, 0.72]) {
      box('wall', x, 1, 0.412, 0.68, 1.31, 0.034, 0.78)
      box('iron', x, 1.38, 0.44, 0.5, 0.32, 0.05)
      lit.box('paper', [x, 1.38, 0.47], [0.43, 0.243, 0.014], 0, 0.19)
      for (let i = -5; i <= 5; i++) b.place([x, 1.27, 0.483], 0, () => {
        box('iron', 0, 0.19, 0, 0.008, 0.028, 0.01)
      }, i * 0.18)
      b.place([x, 1.27, 0.49], 0, () => box('iron', 0, 0.092, 0, 0.011, 0.19, 0.01), random() - 0.5)
      for (const dx of [-0.2, 0, 0.2]) {
        b.tube('iron', [x + dx, 1, 0.42], [x + dx, 1, 0.51], 0.064, 0.08, 12)
        box('iron', x + dx, 1, 0.51, 0.119, 0.119, 0.01, 0.45, 0.004)
        box('paper', x + dx, 1.043, 0.52, 0.012, 0.031, 0.01)
        lit.box('iron', [x + dx, 0.83, 0.446], [0.044, 0.044, 0.035], 0, random())
      }
      for (let i = 0; i < 6; i++) box('iron', x, 0.42 + i * 0.053, 0.43, 0.49, 0.022, 0.02)
      pipe(x, 1.72, 0, 2.16, 0.09, 2)
      for (let i = 0; i < 7; i++) pipe(x, 1.74 + i * 0.05, 0, 1.765 + i * 0.05, 0.142)
      cable([[x, 2.16, 0], [x, 2.41, -0.12], [-1.14, 2.7, -0.12], [-2.3, 2.27, 1.93]], 0.022)
    }
  })
  at(furniture.switchboard, 0, () => {
    box('wood', 0, 1.62, 0, 1.79, 1.74, 0.23)
    for (let i = -2; i <= 2; i++) {
      const x = 0.33 * i
      box('iron', x, 1.65, 0.13, 0.27, 1.45, 0.05, 2)
      for (const y of [1.1, 1.63, 2.14]) {
        box('paper', x, y, 0.175, 0.2, 0.095, 0.07)
        b.tube('iron', [x, y, 0.2], [x, y + 0.19, 0.243], 0.018)
        box('iron', x, y + 0.19, 0.235, 0.125, 0.04, 0.039)
      }
    }
  })

  at(furniture.files, -turn, () => {
    for (let i = -3; i <= 3; i++) {
      const x = i * 0.633
      box('iron', x, 0.96, 0, 0.62, 1.92, 0.61, 1.4)
      for (let j = 0; j < 5; j++) {
        const y = 0.24 + j * 0.363, z = random() * 0.06
        box('iron', x, y, z, 0.583, 0.335, 0.65, 2.24)
        box('paper', x, y + 0.052, z + 0.329, 0.22, 0.067, 0.009, random() + 0.4)
        box('iron', x, y - 0.045, z + 0.349, 0.19, 0.042, 0.063, 0.48)
      }
    }
  })
  at(furniture.shelves, Math.PI, () => {
    box('wood', 0, 1.32, -0.28, 4.12, 2.64, 0.051)
    for (const x of [-2, -1, 0, 1, 2]) box('wood', x, 1.32, 0, 0.066, 2.64, 0.57)
    for (let j = 0; j <= 6; j++) {
      const y = 0.09 + j * 0.42
      box('wood', 0, y, 0, 4.12, 0.055, 0.61, 1.8)
      if (j === 6) continue
      for (let i = 0; i < 4; i++) {
        const count = Math.floor(random() * 6) + 4
        for (let k = 0; k < count; k++) {
          const x = i - 1.9 + k * 0.098, h = 0.27 + random() * 0.088, z = random() * 0.09
          box('paper', x, y + 0.026 + h * 0.5, z, 0.09, h, 0.38, 0.13 + random() * 0.6)
          box('paper', x, y + 0.14, z + 0.192, 0.064, 0.071, 0.006, 1.26)
        }
      }
    }
  })
  at(furniture.desk, -turn, () => {
    box('wood', 0, 0.79, 0, 2.48, 0.097, 1.07, 2.1, 0.021)
    box('wood', 0, 0.49, 0.37, 2.26, 0.51, 0.07, 0.68)
    for (const x of [-0.85, 0.85]) {
      box('wood', x, 0.38, 0, 0.52, 0.76, 0.91, 1.2)
      box('wood', x, 0.4, 0.46, 0.42, 0.6, 0.04, 1.9, 0.018)
    }
    for (let j = 0; j < 7; j++) {
      b.place([0.83, 0.87 + j * 0.06, 0.09], random() * 0.28, () => {
        box('paper', 0, 0, 0, 0.31, 0.059, 0.43, 0.77)
        box('wood', 0, 0, 0.21, 0.322, 0.061, 0.03, 2)
      })
    }
    for (let j = 0; j < 8; j++) page(random() - 0.48, 0.84 + j * 0.004, random() * 0.52 - 0.25)
    // Bakelite telephone with a raised handset and rotary dial.
    box('glass', -0.46, 0.91, 0.24, 0.29, 0.15, 0.27, 1, 0.039)
    pipe(-0.46, 0.98, 0.27, 1, 0.081, 3)
    box('glass', -0.46, 1.067, 0.16, 0.37, 0.059, 0.075, 1, 0.026)
    for (const x of [-0.6, -0.32]) pipe(x, 0.99, 0.16, 1.057, 0.052)
    pipe(-0.93, 0.84, -0.13, 0.88, 0.153, 2)
    pipe(-0.93, 0.86, -0.13, 1.31, 0.024, 4)
    lampshade(lit, [-0.93, 1.16, -0.13], 0.24, 0.15)
    for (const y of [1.16, 1.39]) pipe(-0.93, y, -0.13, y + 0.013, y === 1.16 ? 0.244 : 0.152)
  })
  at(furniture.seat, 0, () => {
    for (const x of [-0.23, 0.23]) for (const z of [-0.23, 0.23]) box('wood', x, 0.25, z, 0.05, 0.5, 0.05)
    box('wood', 0, 0.48, 0, 0.57, 0.06, 0.57)
    box('wood', 0.25, 0.75, 0, 0.058, 0.58, 0.53)
  })
  at(furniture.bench, 0, () => {
    for (const x of [-1.28, 0, 1.28]) box('iron', x, 0.27, 0, 0.06, 0.54, 0.5)
    for (let i = 0; i < 4; i++) {
      box('wood', 0, 0.54, -0.21 + i * 0.14, 2.92, 0.058, 0.126, 2)
      box('wood', 0, 0.72 + i * 0.14, 0.23, 2.92, 0.126, 0.058, 2)
    }
  })
  for (let i = 0; i < 32; i++) page(1 + random() * 4.85, 0.005 + i * 0.00036, -1.2 - random() * 6.8)
}
