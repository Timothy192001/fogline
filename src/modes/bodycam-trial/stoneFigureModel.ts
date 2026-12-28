import { carvingDepth, type Bay } from './stoneFigurePlacement.ts'

const { sin, cos, PI, exp, abs } = Math
type Point = [x: number, y: number, z: number, value: number]
type Section = [height: number, centre: number, widthRadius: number, depthRadius: number, z: number, light: number]
const bell = (x: number) => exp(-x * x)

// A single indexed carving. Closed rings share vertices right around the back.
// Value is baked cavity shading, independent of the moving light and shadows.
export function carveFigure(bay: Bay) {
  const position: number[] = [], color: number[] = [], index: number[] = [], uv: number[] = []
  function vertex([x, y, z, value]: Point) {
    const stain = sin(32 * x + 7 * y + sin(49 * z)) * sin(23 * y - 13 * x)
    const v = value * (0.91 + 0.14 * stain + 0.09 * cos(93 * x - 14 * y))
    position.push(x, y, carvingDepth(bay, y, z))
    color.push(v, v * 0.915, v * (0.78 + 0.06 * stain))
    uv.push(1.52 * x + 0.81 * z, 1.52 * y - 0.49 * z)
  }
  function loft(sides: number, rows: number, sample: (angle: number, row: number, side: number) => Point) {
    const end = position.length / 3 + rows * sides
    const bottom: Point = [0, 0, 0, 0], top: Point = [0, 0, 0, 0]
    for (let j = 0; j < rows; j++) {
      const start = position.length / 3
      const cap = j ? top : bottom
      for (let i = 0; i < sides; i++) {
        const p = sample(i * 2 * PI / sides, j, i)
        vertex(p)
        if (!j || j === rows - 1) for (let k = 0; k < 4; k++) cap[k] += p[k] / sides
        const a = start + i, b = start + (i + 1) % sides
        if (j > 0) index.push(a - sides, b - sides, a, a, b - sides, b)
        if (!j) index.push(end, b, a)
        if (j === rows - 1) index.push(end + 1, a, b)
      }
    }
    vertex(bottom)
    vertex(top)
  }

  // Octagonal courses with broken arrises. The large missing corner on
  // the upper course cuts through both the front and the return.
  const courses = [
    [0, 0.43, 0.186, 0.04, 0.15], [0.018, 0.446, 0.198, 0.05, 0.42],
    [0.086, 0.446, 0.198, 0.09, 0.54], [0.108, 0.421, 0.182, 0.12, 0.86],
    [0.119, 0.377, 0.155, 0.03, 0.19], [0.204, 0.376, 0.155, 0.032, 0.49],
    [0.214, 0.391, 0.167, 0.066, 0.21], [0.229, 0.414, 0.186, 0.073, 0.82],
    [0.283, 0.414, 0.186, 0.119, 0.65], [0.3, 0.399, 0.175, 0.128, 0.94],
  ]
  loft(8, courses.length, (_, j, i) => {
    const [y, x, z, chip, tint] = courses[j]
    const cut = j > 5 ? 0.027 : chip, breakage = j > 5 ? chip : 0.036
    const [u, v] = [[x - cut, z], [x, z - cut], [x, -z + 0.04], [x - 0.04, -z],
      [-x + 0.03, -z], [-x, -z + 0.03], [-x, z - breakage * 0.69], [-x + breakage, z]][i]
    return [u, y, v, i === 6 ? tint * 0.54 : tint]
  })

  // Pleats curve around the planted leg and spread out from the clasp.
  // Several harmonics of unequal spacing keep adjacent flutes distinct.
  function cloth(sections: Section[], sides: number, folds: number, sweep: number, fall: number) {
    loft(sides, sections.length, (a, j) => {
      const [y, x, w, d, z, value] = sections[j]
      const t = (y - sections[0][0]) / (sections[sections.length - 1][0] - sections[0][0])
      const phase = folds * (a + sweep * t * t + 0.044 * sin(3 * a + 4 * t)) + 0.72 * sin(5 * a - t)
      const crest = (1 + cos(phase + 0.28 * sin(2 * phase))) * 0.5
      const wave = 0.74 * crest + 0.26 * (0.5 + 0.5 * sin(7 * a + t * 3))
      const r = 0.69 + 0.31 * wave
      const edge = fall * (1 - t) ** 3 * (sin(3 * a + 0.5) + 0.43 * sin(8 * a))
      return [x + w * (0.4 + 0.6 * r) * sin(a), y + edge,
        z + d * r * cos(a), value * (0.048 + 0.95 * wave ** 1.55)]
    })
  }
  cloth([
    [0.282, -0.034, 0.349, 0.177, 0, 0.14], [0.329, -0.027, 0.357, 0.189, 0, 0.78],
    [0.38, -0.019, 0.342, 0.188, 0, 0.92], [0.49, 0, 0.301, 0.177, 0, 1],
    [0.71, 0.017, 0.274, 0.174, -0.004, 0.86], [0.93, 0.026, 0.268, 0.153, 0, 0.39],
    [1.12, 0.022, 0.255, 0.142, 0, 0.14], [1.43, 0, 0.215, 0.13, 0, 0.22],
  ], 96, 17, 0.16, 0.012)
  cloth([
    [0.954, 0.019, 0.369, 0.19, 0.008, 0.36], [0.978, 0.018, 0.388, 0.199, 0.008, 1.3],
    [1.017, 0.017, 0.383, 0.197, 0.008, 0.98], [1.11, 0.006, 0.36, 0.192, 0.006, 1],
    [1.29, -0.012, 0.32, 0.181, 0, 0.92], [1.51, -0.023, 0.286, 0.183, 0, 0.84],
    [1.75, -0.043, 0.271, 0.193, 0.003, 0.93], [1.96, -0.051, 0.307, 0.197, 0, 1],
    [2.103, -0.04, 0.311, 0.171, -0.007, 0.77], [2.158, -0.038, 0.219, 0.141, 0, 0.54],
    [2.187, -0.04, 0.11, 0.111, 0, 0.38],
  ], 96, 14, -0.38, 0.063)

  // Hanging sleeve and open hand on the low side.
  cloth([
    [1.246, -0.483, 0.117, 0.11, 0.031, 0.25], [1.29, -0.478, 0.135, 0.124, 0.031, 1],
    [1.34, -0.463, 0.131, 0.122, 0.029, 0.77], [1.56, -0.414, 0.111, 0.114, 0, 0.68],
    [1.71, -0.382, 0.13, 0.117, -0.01, 0.78], [1.91, -0.33, 0.153, 0.123, 0, 0.86],
    [2.07, -0.278, 0.124, 0.112, 0, 0.88], [2.13, -0.235, 0.07, 0.082, 0, 0.77],
  ], 44, 8, 0.51, 0.059)
  // The other sleeve falls in a deep pocket under the bent elbow.
  cloth([
    [1.338, 0.357, 0.061, 0.055, 0.015, 0.31], [1.413, 0.373, 0.119, 0.09, 0.012, 0.72],
    [1.589, 0.364, 0.157, 0.126, 0.013, 0.7], [1.793, 0.349, 0.195, 0.146, 0.014, 0.88],
    [1.933, 0.311, 0.19, 0.143, 0.012, 0.83], [2.057, 0.242, 0.108, 0.101, -0.005, 0.9],
    [2.116, 0.203, 0.079, 0.067, -0.011, 0.69],
  ], 56, 10, -0.42, 0.038)
  cloth([
    [1.758, 0.356, 0.136, 0.108, 0.05, 0.49], [1.845, 0.405, 0.132, 0.117, 0.062, 0.94],
    [1.966, 0.445, 0.104, 0.105, 0.08, 0.92], [2.076, 0.481, 0.093, 0.085, 0.1, 0.82],
    [2.1, 0.49, 0.097, 0.086, 0.106, 1.2], [2.129, 0.494, 0.087, 0.08, 0.108, 0.36],
  ], 40, 7, 0.44, 0.03)

  // Rounded cuts along the local Y axis, optionally leaned to the right.
  function oval(x: number, y: number, z: number, w: number, h: number, d: number, tilt: number, light: number) {
    loft(12, 7, (a, j) => {
      const lat = (j - 3) * 0.47, u = w * sin(a) * cos(lat), v = h * sin(lat)
      return [x + cos(tilt) * u + sin(tilt) * v, y + cos(tilt) * v - sin(tilt) * u,
        z + d * cos(a) * cos(lat), light * (0.68 + 0.32 * cos(lat))]
    })
  }
  oval(-0.54, 1.22, 0.057, 0.052, 0.132, 0.047, 0.49, 0.72)
  for (let i = 0; i < 4; i++) {
    oval(-0.647 + 0.023 * i, 1.127 - 0.012 * i, 0.071, 0.014, i === 1 ? 0.081 : 0.066, 0.016, 0.62, 0.71)
  }
  oval(-0.519, 1.147, 0.083, 0.019, 0.06, 0.021, -0.08, 0.94)

  // Chiselled cross, squared ends, bevelled rails and a narrow raised fillet.
  const lean = 0.394
  function crossPoint(u: number, v: number, z: number, light: number): Point {
    return [0.534 + cos(lean) * u + sin(lean) * v, 2.215 + cos(lean) * v - sin(lean) * u, z, light]
  }
  function rail(y: number, w: number, h: number, z: number, d: number, light: number) {
    const b = Math.min(w, h, d) * 0.34
    loft(8, 4, (_, j, i) => {
      const bevel = j === 0 || j === 3 ? b * 0.88 : 0
      const x = w - bevel, depth = d - bevel, cut = b - bevel
      const [u, v] = [[x - cut, depth], [x, depth - cut], [x, cut - depth], [x - cut, -depth],
        [cut - x, -depth], [-x, cut - depth], [-x, depth - cut], [cut - x, depth]][i]
      return crossPoint(u, y + [-h, b - h, h - b, h][j], z + v, light * (bevel ? 1.29 : 1))
    })
  }
  rail(0.12, 0.041, 0.293, 0.137, 0.034, 0.85)
  rail(0.261, 0.194, 0.04, 0.137, 0.036, 0.98)
  rail(0.157, 0.014, 0.234, 0.17, 0.008, 1.18)
  rail(0.261, 0.171, 0.013, 0.172, 0.008, 1.12)
  oval(0.514, 2.177, 0.109, 0.07, 0.114, 0.061, lean, 0.71)
  for (let i = 0; i < 4; i++) {
    const [x, y] = crossPoint(0.016, 0.05 - 0.032 * i, 0, 0)
    oval(x, y, 0.18, 0.017, 0.049 - i * 0.003, 0.021, lean + PI / 2, 1.01 - 0.085 * i)
  }
  oval(0.486, 2.231, 0.161, 0.022, 0.067, 0.028, 0.79, 1.13)

  // Shawl roll, clasp and the stone cord falling away from it.
  oval(-0.046, 2.151, 0.016, 0.231, 0.06, 0.149, 0.02, 0.77)
  oval(-0.046, 2.119, 0.141, 0.057, 0.064, 0.032, 0, 0.42)
  oval(-0.046, 2.119, 0.163, 0.04, 0.047, 0.02, 0, 1.22)
  for (const side of [-1, 1]) {
    oval(-0.04 + side * 0.035, 1.947, 0.161, 0.011, 0.17, 0.017, -side * 0.15, 0.76)
  }
  oval(-0.038, 1.784, 0.181, 0.037, 0.053, 0.018, 0, 1.09)
  oval(-0.048, 2.212, -0.008, 0.103, 0.151, 0.098, 0, 0.29)

  // Carve the orbits, nose, cheek planes and mouth into the same bowed
  // surface. The hairline curves around the temples into the nape.
  loft(48, 31, (a, j) => {
    const lat = (j - 15) * 0.1, h = sin(lat), r = cos(lat)
    const jaw = 1 - 0.23 * Math.max(-h, 0)
    const u = sin(a) * r * jaw, face = Math.max(0, cos(a))
    const eye = bell((abs(u) - 0.39) / 0.22) * bell((h - 0.04) / 0.134)
    const brow = bell((abs(u) - 0.35) / 0.32) * bell((h - 0.2 + 0.12 * abs(u)) / 0.08)
    const nose = bell(u / 0.16) * bell((h + 0.092) / 0.27)
    const mouth = bell(u / 0.29) * bell((h + 0.476 + 0.39 * u * u) / 0.046)
    const hair = Math.min(1, Math.max(0, 12 * (h + 0.68 - 1.19 * face + 0.045 * sin(6 * a))))
    const lock = hair * (0.64 + 0.36 * cos(18 * a + 5 * h + sin(6 * a)))
    const x = u * (0.135 + 0.019 * lock)
    const y = 0.182 * h + 0.012 * lock
    const z = r * cos(a) * (0.15 + 0.021 * lock) + face * (
      0.055 * nose + 0.017 * brow - 0.025 * eye - 0.012 * mouth + 0.044 * bell((h + 0.73) / 0.36))
    const tone = 0.91 + face * (0.23 * brow - 0.82 * eye - 0.76 * mouth) + 0.48 * lock - 0.56 * hair
    const down = y * cos(0.43) - z * sin(0.43), forward = z * cos(0.43) + y * sin(0.43)
    return [-0.056 + x - 0.16 * forward + 0.12 * down, 2.397 + down - 0.12 * x,
      0.04 + forward + 0.16 * x, tone]
  })
  return { position, color, index, uv }
}
