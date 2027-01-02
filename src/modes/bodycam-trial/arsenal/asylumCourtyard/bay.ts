import type { Builder } from '../../asylum.ts'
import { posts, vanX } from './layout.ts'

/** Ambulance backed up under a skeletal loading canopy. Livery uses a
 * faded oxblood belt and paired pulse traces on the rear door panels. */
export function ambulanceBay(b: Builder, paint: Builder) {
  for (const [x, z, w, d] of posts) {
    b.box('iron', [x, 1.61, z], [w * 0.55, 3.22, d * 0.55], 0.01)
    b.box('wall', [x, 0.32, z], [w, 0.64, d], 0.012, 0.63)
    for (const h of [0.83, 1.09, 1.35]) b.box('paper', [x, h, z], [0.14, 0.12, 0.14])
    b.place([x + Math.sign(vanX - x) * 0.31, 2.92, z], 0, () =>
      b.box('iron', [0, 0, 0], [0.94, 0.085, 0.08]), Math.sign(vanX - x) * Math.PI / 4)
  }
  for (const s of [-1, 1]) {
    b.box('iron', [vanX + 2.24 * s, 3.23, -7.46], [0.14, 0.18, 7.65])
    b.box('iron', [vanX, 3.23, -7.565 + 3.425 * s], [5.21, 0.18, 0.15])
    for (let i = 0; i < 6; i++) b.box('paper', [vanX + s * 1.57, 0.012, -4.8 - i * 1.22], [0.081, 0.004, 0.94], 0, 0.46)
  }
  for (let i = 0; i <= 17; i++) {
    if (i === 2 || i === 13) continue
    b.box('iron', [vanX - 2.55 + i * 0.3, 3.35, -7.46], [0.297, 0.04, 7.73], 0, 0.57)
    b.box('iron', [vanX - 2.55 + i * 0.3, 3.39, -7.46], [0.042, 0.045, 7.73])
  }

  b.place([vanX, 0, -7.8], 0, () => paint.place([vanX, 0, -7.8], 0, () => {
    b.box('iron', [0, 0.55, 0], [1.91, 0.32, 5.47], 0.055)
    b.box('paper', [0, 1.48, -0.89], [2.08, 1.97, 3.64], 0.095, 1.28)
    b.box('paper', [0, 0.97, 1.83], [1.96, 0.91, 1.88], 0.083, 1.1)
    b.box('glass', [0, 1.72, 1.46], [1.89, 0.78, 1.14], 0.067)
    b.box('paper', [0, 2.13, 1.42], [2.01, 0.13, 1.33], 0.056)
    b.box('iron', [0, 0.6, -2.744], [2.12, 0.17, 0.22], 0.03)
    b.box('iron', [0, 0.59, 2.72], [2.04, 0.18, 0.18], 0.035)
    b.box('iron', [0, 2.5, -1.93], [1.61, 0.11, 0.24], 0.035)
    for (const s of [-1, 1]) {
      paint.box('paper', [s * 0.51, 2.6, -1.93], [0.54, 0.16, 0.26], 0.053)
      b.box('paper', [s * 0.974, 1.75, 1.03], [0.064, 0.78, 0.14])
      b.box('iron', [s * 1.054, 1.66, 1.94], [0.27, 0.044, 0.064])
      b.box('glass', [s * 1.153, 1.71, 1.94], [0.1, 0.32, 0.19], 0.03)
      b.box('glass', [s * 0.516, 1.52, -2.709], [0.915, 1.74, 0.024], 0.01)
      b.box('paper', [s * 0.516, 1.52, -2.723], [0.871, 1.68, 0.021], 0.008, 1.17)
      b.box('glass', [s * 0.516, 1.855, -2.743], [0.7, 0.61, 0.026], 0.012)
      b.box('iron', [s * 0.21, 1.15, -2.773], [0.19, 0.057, 0.054], 0.01)
      const trace = [[0.17, 0.956], [0.42, 0.956], [0.49, 1.081], [0.56, 0.83], [0.63, 0.956], [0.86, 0.956]]
      for (let j = 1; j < trace.length; j++) {
        const [ax, ay] = trace[j - 1], [bx, by] = trace[j]
        paint.tube('paper', [s * ax, ay, -2.741], [s * bx, by, -2.741], 0.013, 0.013, 5)
      }
      paint.box('paper', [s * 0.516, 1.39, -2.742], [0.872, 0.128, 0.017])
      paint.box('paper', [s * 1.047, 1.39, -0.89], [0.019, 0.128, 3.49])
      b.box('glass', [s * 1.041, 1.86, -1.18], [0.024, 0.59, 2.14], 0.01, 1.97)
      for (let i = 0; i < 4; i++) b.box('iron', [s * 1.06, 1.86, -2.11 + i * 0.62], [0.023, 0.61, 0.037])
      for (const dy of [0.84, 1.1, 1.91]) {
        if (dy < 1.2) paint.box('paper', [s * 0.956, dy, -2.697], [0.118, 0.18, 0.071], 0.02)
        b.box('iron', [s * 0.89, dy, -2.768], [0.114, 0.068, 0.04], 0.008)
      }
      b.box('paper', [s * 0.71, 1.03, 2.78], [0.398, 0.232, 0.028], 0.012, 1.9)
      for (const z of [-1.79, 1.86]) {
        const wheel = (r: number, start: number, end: number, shade: number) =>
          b.tube('iron', [s * start, 0.402, z], [s * end, 0.402, z], r, r, 16, shade)
        wheel(0.41, 0.78, 1.096, 0.19)
        for (const [r, depth, tint] of [[0.412, 1.096, 0.22], [0.268, 1.102, 1.66], [0.17, 1.108, 0.56], [0.098, 1.121, 1.9]]) {
          b.tube('iron', [s * depth, 0.402, z], [s * (depth + 0.004), 0.402, z], r, 0.001, 16, tint)
        }
      }
    }
    for (let i = 0; i < 5; i++) b.box('iron', [0, 0.83 + 0.078 * i, 2.773], [0.82, 0.05, 0.057])
  }))
}
