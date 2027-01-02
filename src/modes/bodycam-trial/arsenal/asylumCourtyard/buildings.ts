import { generator, type Builder } from '../../asylum.ts'
import { altar, buttresses, chapelWalls, naveX, pews } from './layout.ts'

const pi = Math.PI

// Radial stone voussoirs. Local z is the centre of the arch cross-section.
function arch(b: Builder, x: number, y: number, z: number, radius: number, width: number, depth: number,
  count: number, circle = false) {
  const angle = (circle ? 2 : 1) * pi / count
  for (let i = 0; i < count; i++) {
    b.place([x, y, z], 0, () => {
      b.box('wall', [radius, 0, 0], [width, angle * (radius + width / 2), depth], 0.009, 1.22 - (i % 3) * 0.13)
    }, angle * (i + 0.5))
  }
}

function cross(b: Builder, x: number, y: number, z: number, scale: number) {
  b.box('wood', [x, y, z], [0.13 * scale, 1.68 * scale, 0.12 * scale], 0.01, 2)
  b.box('wood', [x, y + 0.3 * scale, z], [1.03 * scale, 0.13 * scale, 0.13 * scale], 0.01, 2)
}

export function chapel(b: Builder, glow: Builder) {
  const random = generator(317)
  const x = naveX
  for (const [cx, z, w, d] of chapelWalls) {
    if (d < 1) {
      const h = z < -20 ? 4.31 : 3.97
      b.box('wall', [cx, h / 2, z], [w, h, d], 0.018, 0.86)
      b.box('wall', [cx, 0.29, z], [w + 0.05, 0.58, d + 0.11], 0.02, 0.53)
      continue
    }
    // Shattered clerestory. Leave splintered wall teeth between the openings.
    b.box('wall', [cx, 0.78, z], [w, 1.56, d])
    b.box('wall', [cx, 1.54, z], [w + 0.08, 0.12, d], 0.015, 0.7)
    for (let i = 0; i < 4; i++) {
      const pz = z + 3.3 - 2.2 * i
      const h = (cx > x && i === 1) ? 0.37 : 2.24 + random() * 0.6
      b.box('wall', [cx, 1.56 + h / 2, pz], [w, h, 1.14])
      b.box('wall', [cx, 2.31, pz], [0.61, 0.32, 0.5], 0.02, 0.66)
      for (let j = 0; j < 3; j++) b.box('wall', [cx, 1.56 + h, pz + (j - 1) * 0.36], [w, random() * 0.45 + 0.1, 0.35], 0.012)
      if (i === 3 || h < 1) continue
      for (let j = -1; j <= 1; j++) b.box('iron', [cx, 2.67, pz - 1.1 + j * 0.26], [0.035, 2.19, 0.035])
      b.box('iron', [cx, 2.54, pz - 1.1], [0.043, 0.05, 1.18])
    }
  }

  for (const [cx, z, w, d] of buttresses) {
    const h = z > -12.1 ? 4.32 : 2.16
    b.box('wall', [cx, h / 2, z], [w, h, d], 0.02, 0.81)
  }

  // Front gable with a round tracery window, moulded entrance and broken roof.
  b.box('wall', [x, 3.66, -12.19], [2.04, 0.62, 0.38])
  arch(b, x, 2.32, -12.19, 1.11, 0.27, 0.56, 15)
  for (const s of [-1, 1]) {
    b.box('wall', [x + s * 1.12, 1.17, -12.19], [0.28, 2.34, 0.56], 0.02, 1.17)
    for (const h of [0.21, 2.29]) b.box('wall', [x + s * 1.12, h, -12.19], [0.43, 0.24, 0.67], 0.015)
    b.tube('wall', [x + s * 2.59, 4.32, -12.04], [x + s * 2.59, 5.11, -12.04], 0.4, 0.01, 4)
    for (let i = 0; i < 12; i++) {
      const dx = 0.12 + i * 0.24
      const top = 6.49 - dx * 0.89, bottom = dx < 0.6 ? 5.57 : 3.96
      b.box('wall', [x + s * dx, (top + bottom) / 2, -12.19], [0.24, top - bottom, 0.38])
    }
    b.place([x + s * 1.47, 5.24, -12.19], 0, () =>
      b.box('wall', [0, 0, 0], [4.1, 0.22, 0.58], 0.01, 0.73), -s * 0.73)
    // Exposed scissor trusses under the last few strips of roof.
    for (const z of [-12.61, -15.22, -17.39, -19.97]) {
      if (s === 1 && z === -15.22) continue
      b.place([x + s * 1.4, 5.12, z], 0, () => {
        b.box('wood', [0, 0, 0], [3.91, 0.22, 0.19])
        if (z === -12.61 || z === -19.97) {
          for (let j = -5; j <= 5; j++) {
            const len = 0.57 + random() * (s === 1 ? 1.9 : 3.5)
            b.box('wood', [j * 0.34, 0.14, (z === -12.61 ? -1 : 1) * (len / 2 - 0.24)], [0.333, 0.09, len])
          }
        }
      }, -s * 0.73)
    }
  }
  arch(b, x, 4.77, -12.18, 0.73, 0.24, 0.5, 21, true)
  for (let i = 0; i < 6; i++) b.place([x, 4.77, -12.19], 0, () =>
    b.box('iron', [0, 0, 0], [0.043, 1.34, 0.052]), pi * i / 6)
  cross(b, x, 7.16, -12.19, 0.93)
  cross(b, x, 2.86, -20, 1.44)
  b.box('wood', [x, 4.1, -20.04], [5.86, 0.24, 0.19])
  b.box('wood', [x, 4.25, -16.25], [0.22, 0.21, 7.51])
  b.box('wood', [x, 5.31, -12.54], [0.21, 2.37, 0.18])
  // Fallen masonry and discarded slats close to the walls.
  for (let i = 0; i < 65; i++) {
    const px = x + (i % 2 ? 1 : -1) * (1.59 + random() * 0.81), z = -11.4 - random() * 8.45
    b.place([px, 0.04, z], random() * pi, () =>
      b.box(i % 4 ? 'wall' : 'wood', [0, 0, 0], [0.12 + random() * 0.4, 0.13, 0.15], 0, 0.77), random() * 0.8)
  }
  for (const [cx, z, w, d] of pews) {
    b.box('wood', [cx, 0.46, z], [w, 0.09, d], 0.012, 1.8)
    for (let i = 0; i < 3; i++) b.box('wood', [cx, 0.6 + 0.16 * i, z + 0.22], [w, 0.14, 0.085], 0.009, 1.7)
    for (const s of [-1, 1]) b.box('wood', [cx + s * (w / 2 - 0.05), 0.42, z], [0.1, 0.84, d], 0.01)
  }
  const [, az, w, d] = altar
  b.box('wall', [x, 0.53, az], [w - 0.34, 1.06, d - 0.18], 0.025)
  b.box('wall', [x, 1.09, az], [w, 0.13, d], 0.025, 1.3)
  for (const dx of [-0.82, -0.71, 0.43, 0.65, 0.75, 0.88]) {
    const y = 1.28 + random() * 0.21
    b.tube('paper', [x + dx, 1.14, az], [x + dx, y, az], 0.034)
    glow.tube('paper', [x + dx, y, az], [x + dx, y + 0.084, az], 0.022, 0.001, 5)
  }
}

export function facade(b: Builder, glow: Builder) {
  b.box('wall', [0, 3.06, -1.83], [2.44, 0.42, 3.66])
  b.box('wall', [0, 6.42, -3.35], [21.98, 6.48, 0.36])
  b.box('wall', [0, 3.04, -3.36], [2.5, 0.44, 0.38])
  for (const s of [-1, 1]) {
    b.box('wall', [6.06 * s, 1.61, -1.75], [9.88, 3.22, 3.5])
    b.box('wall', [6.1 * s, 0.33, -3.57], [9.8, 0.66, 0.18], 0.022, 0.51)
    b.box('wall', [1.29 * s, 1.48, -3.59], [0.34, 2.96, 0.27], 0.025, 1.2)
    b.box('iron', [1.1 * s, 1.2, -1.68], [0.048, 0.074, 3.32])
    for (let i = 0; i < 4; i++) {
      const x = s * (2.82 + 2.23 * i)
      for (const y of [1.81, 5.58, 8.12]) {
        if (y < 2 && x > 4) continue
        b.box('glass', [x, y, -3.554], [1.24, 1.81, 0.066])
        if (x < 0 && (i === 1 && y === 5.58 || i === 3 && y === 1.81)) {
          glow.box('paper', [x, y, -3.59], [1.13, 1.74, 0.02], 0, 0.046)
        }
        for (const u of [-1, 1]) {
          b.box('wall', [x + u * 0.652, y, -3.613], [0.11, 1.94, 0.2], 0, 0.79)
          b.box('wall', [x, y + u * 0.94, -3.618], [1.52, 0.13, 0.25], 0.01, 0.94)
        }
        for (let k = -2; k <= 2; k++) b.box('iron', [x + 0.204 * k, y, -3.65], [k ? 0.026 : 0.062, 1.82, 0.053])
        for (const v of [-0.39, 0.39]) b.box('iron', [x, y + v, -3.66], [1.22, 0.062, 0.054])
        if (i === 2 || (y < 2 && i === 0)) b.place([x, y - 0.11, -3.71], 0, () =>
          b.box('wood', [0, 0, 0], [1.56, 0.19, 0.048], 0, 2.2), 0.24 * s)
      }
      b.tube('iron', [x - s * 1.06, 0, -3.61], [x - s * 1.06, 9.74, -3.61], 0.066)
    }
  }
  for (const y of [3.44, 3.74, 6.93, 9.44, 9.71]) b.box('wall', [0, y, -3.46], [22, 0.19, 0.54], 0.023, 0.65)
  b.box('wall', [0, 5.68, -3.55], [2.62, 3.58, 0.26], 0.018, 0.68)
  cross(b, 0, 5.75, -3.75, 1.41)
  for (const x of [-8.1, -7.2, 2.9, 6.8]) {
    b.box('wall', [x, 10.04, -3.36], [0.71, 1.29, 0.51])
    b.box('wall', [x, 10.69, -3.36], [0.87, 0.14, 0.66])
  }
}
