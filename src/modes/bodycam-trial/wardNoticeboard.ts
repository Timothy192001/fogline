import { HALL } from './asylum.ts'

// Shop coordinates in mm from the top left, looking at the left wall.
// X runs down the hall (-Z), Y down the board, depth towards the aisle.
export const BOARD = { width: 1130, height: 820, rim: 54, bed: 14, bottom: HALL.dado + 0.122, z: 1.25 }
export const FORMS = [
  { x: 124, y: 255, width: 262, height: 383, angle: -0.069, pins: [0.17, 0.9], curl: false },
  { x: 384, y: 103, width: 292, height: 375, angle: 0.044, pins: [0.45], curl: false },
  { x: 717, y: 299, width: 243, height: 359, angle: -0.104, pins: [0.09, 0.78], curl: true },
] as const
type Form = typeof FORMS[number]

// Atlas pixels. Leave gutters between materials for the oblique mip levels.
export const ATLAS = {
  size: 1024,
  backing: { x: 16, y: 16, width: 992, height: 480 },
  page: (i: number) => ({ x: 20 + 340 * i, y: 540, width: 300, height: 380 }),
}

export function onBoard(form: Form, x: number, y: number) {
  const c = Math.cos(form.angle), s = Math.sin(form.angle)
  return [form.x + x * c - y * s, form.y + x * s + y * c] as const
}

export function paperPoint(i: number, u: number, v: number) {
  const form = FORMS[i]
  const x = form.width * u, y = form.height * v
  // Hang the sheets at distinct depths where they overlap. Light puckering
  // below the pins, with one dog-ear rolled around a diagonal cylinder.
  const wave = 1.6 * v * (1 + Math.sin(u * 9 + v * 4 + i))
  const arc = form.curl ? Math.max(0, x + y - form.width - form.height + 95) * Math.SQRT1_2 : 0
  const radius = 32
  const pull = (arc - radius * Math.sin(arc / radius)) * Math.SQRT1_2
  const rise = radius * (1 - Math.cos(arc / radius))
  return [...onBoard(form, x - pull, y - pull), BOARD.bed + 2 + i * 4 + wave + rise] as const
}

export function buildWardNoticeboard() {
  const { width, height, bed, rim } = BOARD
  const position: number[] = [], uv: number[] = [], color: number[] = [], index: number[] = []
  function vertex(x: number, y: number, depth: number, sx: number, sy: number, shade = 1) {
    position.push(-HALL.wall + depth / 1000, BOARD.bottom + (height - y) / 1000, BOARD.z + (width / 2 - x) / 1000)
    uv.push(sx / ATLAS.size, 1 - sy / ATLAS.size)
    color.push(shade, shade, shade)
    return position.length / 3 - 1
  }
  function quad(a: number, b: number, c: number, d: number) {
    index.push(a, b, c, a, c, d)
  }

  const back = ATLAS.backing
  quad(vertex(0, 0, bed, back.x, back.y),
    vertex(0, height, bed, back.x, back.y + back.height),
    vertex(width, height, bed, back.x + back.width, back.y + back.height),
    vertex(width, 0, bed, back.x + back.width, back.y))

  // Mitred rails. Sweep from the wall over a rubbed outer bead and into
  // the dark rebate. Split normals at the arrises and keep grain along each rail.
  const profile = [
    // inset, depth, brightness
    [0, 0, 0.44], [0, 37, 0.75], [5, 44, 1.45], [12, 44, 1],
    [15, 40, 0.62], [18, 40, 0.64], [20, 42, 1.1], [40, 42, 1],
    [46, 47, 1.35], [51, 47, 1.2], [rim, 43, 0.76], [rim, bed, 0.32],
  ]
  for (let side = 0; side < 4; side++) {
    function corner(end: number, step: number) {
      const [inset, depth, shade] = profile[step]
      const k = (side + end) % 4
      const length = side % 2 ? height : width
      const along = end ? length - inset : inset
      return vertex(k === 1 || k === 2 ? width - inset : inset, k >= 2 ? height - inset : inset,
        depth, 16 + 0.81 * along + (side % 2) * 156, 951 + inset + side * 2, shade)
    }
    for (let s = 1; s < profile.length; s++) {
      quad(corner(0, s - 1), corner(0, s), corner(1, s), corner(1, s - 1))
    }
  }

  // Dark rolled edge and a convex, worn brass head. Share rings to smooth
  // the highlight as the beam travels across the pin.
  function tack(x: number, y: number, depth: number) {
    const centre = vertex(x, y, depth + 5, 985, 983, 1.8)
    const sides = 10
    let base = centre
    for (const [r, h, shade] of [[5, 4, 1.1], [8, 2, 0.36], [8, -0.6, 0.12]]) {
      const ring = position.length / 3
      for (let n = 0; n < sides; n++) {
        const a = n * 2 * Math.PI / sides, next = (n + 1) % sides
        vertex(x + r * Math.cos(a), y - r * Math.sin(a), depth + h, 985, 983, shade)
        if (base === centre) index.push(centre, ring + n, ring + next)
        else quad(base + n, ring + n, ring + next, base + next)
      }
      base = ring
    }
  }

  FORMS.forEach((form, i) => {
    const page = ATLAS.page(i)
    const cols = form.curl ? 18 : 8, rows = form.curl ? 24 : 9
    for (let j = 0; j <= rows; j++) {
      for (let k = 0; k <= cols; k++) {
        const u = k / cols, v = j / rows
        const p = vertex(...paperPoint(i, u, v), page.x + page.width * u, page.y + page.height * v)
        if (j && k) quad(p - cols - 2, p - 1, p, p - cols - 1)
      }
    }
    for (const u of form.pins) tack(...paperPoint(i, u, 0.045))
  })
  return { position, uv, color, index }
}
