import { Builder, HALL, generator, type Vec } from './asylum.ts'
import { followWard } from './wardWarningLamp.ts'

// Between the last left door casing (-11.99) and the rib at -13.
// Pattern dimensions in mm. The coat has twisted on its loop, bringing
// the nearer sleeve forward into the light from the double doors.
const wall = -HALL.wall, bay = -12.48, reach = 0.222
const { sin, cos, PI } = Math
function place(u: number, y: number, depth: number): Vec {
  return [wall + reach + (0.5 * u + 0.8660254 * depth) / 1000,
    y / 1000, bay + (0.5 * depth - 0.8660254 * u) / 1000]
}

function hardware() {
  const b = new Builder(generator(71))
  b.place([wall, 0, bay], 0, () => {
    b.box('iron', [0.009, 2.05, 0], [0.018, 0.165, 0.065], 0.006)
    for (const y of [1.993, 2.107]) b.box('iron', [0.019, y, 0], [0.008, 0.014, 0.014], 0.003, 1.7)
    // Curved iron return, worn bright where the hanging tape bears.
    const bend: Vec[] = [[0.015, 2.042, 0], [0.176, 2.018, 0], [reach, 2.021, 0],
      [0.246, 2.036, 0], [0.256, 2.067, 0]]
    for (let i = 1; i < bend.length; i++) b.tube('iron', bend[i - 1], bend[i], 0.01, 0.01, 10, i * 0.42)
    b.box('iron', bend[4], [0.037, 0.042, 0.037], 0.012, 2.1)
  })
  return b.sheets.get('iron')!
}

type Sample = [across: number, height: number, depth: number, light: number]

export function buildWardCoat() {
  const position: number[] = [], color: number[] = [], uv: number[] = [], index: number[] = []
  const random = generator(1941)
  function panel(cols: number, rows: number, width: number, sample: (s: number, t: number) => Sample) {
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const [u, y, d, light] = sample(i / cols, j / rows)
        const k = position.length / 3
        position.push(...place(u, y, d))
        const fade = light * (0.84 + 0.32 * random())
        color.push(fade, fade * 0.92, fade * 0.74)
        uv.push(i / cols * width / 480, y / 480)
        if (i && j) {
          const a = k - cols - 2
          index.push(a, k - 1, k, a, k, a + 1)
        }
      }
    }
  }

  // A collapsed oval gathered at the nape. The pleats fan out under
  // their own weight, running into a water-stained, uneven lower edge.
  function drape(a: number, t: number): Sample {
    const gather = Math.min(1, 0.24 + 5.2 * t)
    const width = gather * (182 + 59 * t * t + 13 * sin(t * 8))
    const pleat = sin(9 * a + 1.8 * sin(4 * t + a)) + 0.44 * sin(17 * a - 6 * t)
    const wave = sin(7 * a - 3 * t)
    const u = width * sin(a) + 20 * sin(5 * t) + 9 * wave * t
    const y = 1976 - 1355 * t - (56 * sin(a) + 35 * sin(a) ** 2) * gather * (1 - t)
      + t ** 6 * (28 * wave + 14 * pleat - 48 * sin(a))
    const d = (56 + 15 * sin(8 * t) + 18 * pleat * gather) * cos(a)
      + 8 * wave + 6 * sin(t * 57 + 6 * a) * (1 - t)
    const opening = Math.abs(a) < Math.max(0.05, 0.66 - 2.9 * t)
    const shade = (0.88 + 0.16 * pleat) * (1 - t ** 5 * (0.46 + 0.18 * wave))
    return [u, y, d, opening ? 0.065 : shade]
  }
  panel(64, 38, 930, (s, t) => drape((2 * s - 1) * PI, t))

  // Raised overlapping front edge. Follow the same creases as the skirt.
  panel(5, 36, 35, (s, t) => {
    const [u, y, d] = drape(0.17 * s - 0.075, 0.21 + 0.79 * t)
    return [u, y, d + 5 + 5 * sin(PI * s), (s === 0 ? 0.28 : 1.12) - 0.22 * t]
  })
  for (const t of [0.29, 0.398, 0.506, 0.722]) {
    const [u, y, d] = drape(0, t)
    panel(10, 2, 78, (s, r) => {
      const radius = 13 - 12 * r ** 4
      return [u + radius * cos(2 * PI * s), y + radius * sin(2 * PI * s), d + 8 + 9 * r, 0.12 + r * 0.13]
    })
  }

  // Rolled collar and notched lapels. Leave a deep, dark V of lining
  // between the two rolls. One point curls over the button stand.
  for (const side of [-1, 1]) {
    const edge = [
      [14, 1978, -36, 19], [38, 1985, 15, 34], [59, 1957, 53, 46],
      [77, 1900, 84, 53], [64, 1868, 95, 32], [78, 1876, 91, 55],
      [69, 1820, 110, 51], [52, 1752, 114, 40], [27, 1670, 95, 22], [4, 1628, 73, 4],
    ]
    panel(10, edge.length - 1, 96, (s, t) => {
      const [u, y, d, w] = edge[Math.round(t * (edge.length - 1))]
      const curl = sin(s * PI)
      return [side * (u + (2 * s - 1) * w) + t * 16, y - side * t * 27 + 14 * s,
        d + 26 * curl - 23 * s, 0.38 + 0.77 * curl + (s === 1 ? 0.62 : 0)]
    })
  }
  panel(4, 12, 24, (s, t) => [
    (t - 0.5) * 57, 1953 + 85 * sin(PI * t), (s - 0.5) * 25, 0.54,
  ])

  // Sleeves sag at different heights. Curl the near cuff out towards the
  // doorway, then turn the fabric back inside itself to make a real bore.
  for (const side of [-1, 1]) {
    const near = side < 0
    function sleeve(s: number, t: number, inset = 0, lining = 0): Sample {
      const a = 2 * PI * s
      const bend = near ? t ** 5 : 0
      const angle = 0.16 + bend * 0.97
      const crumple = sin(a * 4 + 6 * t) + 0.62 * sin(39 * t + 3 * a) + 0.4 * sin(70 * t - a)
      const radius = (85 - 23 * t + 8 * crumple) * Math.min(1, 0.26 + 6 * t)
        + (t > 0.91 ? 6 : 0) - inset
      const around = radius * cos(a), across = radius * sin(a)
      const along = (around * sin(angle) + lining * cos(angle))
      const outward = around * cos(angle) - lining * sin(angle)
      return [
        side * (115 + 128 * (1 - (1 - t) ** 6) + 15 * sin(t * 7) + 25 * bend)
          + 0.8 * across - 0.6 * outward,
        (near ? 1906 : 1826) - 746 * t + along + 4 * crumple,
        21 + 17 * sin(6 * t) + 79 * bend + 0.6 * across + 0.8 * outward,
        0.85 + 0.14 * crumple - 0.18 * t,
      ]
    }
    panel(24, 32, 412, sleeve)
    panel(24, 4, 412, (s, t) => {
      const [u, y, d] = sleeve(s, 1, t === 0 ? 0 : 11 + 46 * t ** 4, Math.max(0, t - 0.25) * 96)
      return [u, y, d, t < 0.5 ? 1.26 : 0.04]
    })
  }
  return { cloth: { position, color, uv, index }, hook: hardware() }
}

// Listen only for changes at scene level. A hall replacement should
// release the old batches even if no further frames are rendered.
interface Scene<T> {
  children: readonly T[]
  addEventListener(event: 'childadded' | 'childremoved', callback: () => void): void
  removeEventListener(event: 'childadded' | 'childremoved', callback: () => void): void
}

export function coatLifecycle<T extends { name: string }>(scene: Scene<T>, mount: (hall: T) => () => void) {
  const attach = followWard(mount)
  const sync = () => attach(scene.children)
  return {
    onInit() {
      scene.addEventListener('childadded', sync)
      scene.addEventListener('childremoved', sync)
      sync()
    },
    dispose() {
      scene.removeEventListener('childadded', sync)
      scene.removeEventListener('childremoved', sync)
      attach([])
    },
  }
}
