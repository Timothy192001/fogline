import { generator, type Vec } from '../../asylum.ts'
import { Batch, black, brass, cream, green, half, iron, nickel, rust } from './batch.ts'
import { partitions, portals, stairs, stairHeight } from './layout.ts'

export const leak = { x: 7.91, z: 6.82, y: 2.62 }
export const lamps: Vec[] = [
  [6.43, 2.21, 8.58], [7.46, 2.3, .83], [1.89, 2.33, 9.14],
  [11.36, 2.57, 3.01], [3.37, 2.52, 1.26], [12.66, 2.24, 13.8],
  [3.22, stairHeight(3.22) + 2.1, 13.58],
]

function flight(b: Batch) {
  const { count, top, foot, centre, depth } = stairs
  const run = foot - top, pitch = run / count
  b.box('wall', [.1, 1.74, centre], [.2, 3.48, 2])
  b.box('ceiling', [top / 2, depth - .1, centre], [top, .2, 2.6])
  b.box('ceiling', [top / 2, depth + 2.78, centre], [top, .16, 2.6])
  for (let i = 0; i < count; i++) {
    const x = top + pitch * (i + .5), y = stairHeight(x)
    b.box('ceiling', [x, y - .18, centre], [pitch, .36, 2.6], 0xd6d7cb)
    b.box('iron', [x + .124, y, centre], [.048, .014, 2.55], i % 5 ? iron : brass)
    for (const z of [13.44, 15.56]) {
      if (i % 4 === 0 || i === count - 1) {
        b.tube('iron', [x, y, z], [x, y + .98, z], .025, iron)
        b.box('iron', [x, y + .02, z], [.13, .04, .13], nickel)
      }
    }
  }
  const mid = (top + foot) / 2, length = Math.hypot(depth, run)
  b.place([mid, depth / 2 + 2.78, centre], 0, () => {
    b.box('ceiling', [0, 0, 0], [length + .2, .17, 2.6])
  }, -Math.atan2(depth, run))
  for (const z of [13.44, 15.56]) {
    for (const h of [.48, .98]) {
      b.tube('iron', [top, depth + h, z], [foot, h, z], .034, h > .5 ? brass : iron)
      b.tube('iron', [.35, depth + h, z], [top, depth + h, z], .034, iron)
    }
    b.tube('iron', [.35, depth, z], [.35, depth + .98, z], .034, iron)
  }
  for (const z of [13.1, 15.9]) {
    b.box('wall', [3.61, 4.85, z], [7.18, 3.1, .2])
  }
  // Upper landing and concrete soffit. Seal the wedge over the last treads.
  b.box('wall', [.1, 4.84, 13.35], [.2, 3.08, .3])
  b.box('wall', [.1, 4.84, 15.65], [.2, 3.08, .3])
  b.box('wall', [.1, 6.22, centre], [.2, .36, 2])
  b.box('wall', [6.5, 4.84, centre], [.2, 3.08, 2.6])
  b.place([.2, 0, centre], half, () => b.sign(0, 6.16, .025, 1.38, 4))
}

function shell(b: Batch) {
  b.box('floor', [7, -.1, 8], [14, .2, 16], 0xd1dad5)
  b.box('ceiling', [7, 3.38, 6.6], [14, .16, 13.2])
  b.box('ceiling', [10, 3.38, 14.5], [8, .16, 2.6])
  for (const { x, z, w, d } of partitions) {
    b.box('wall', [x, 1.65, z], [w, 3.3, d], 0xd9deda)
    const side = w < d, cold = x >= 9 && z <= 8.5
    const high = cold ? 2.46 : 1.36
    const band = (h: number, t: number): Vec => side ? [t, h, d] : [w, h, t]
    const u = x === .1 ? .13 : x === 13.9 ? 13.87 : x, v = z === .1 ? .13 : z === 15.9 ? 15.87 : z
    b.box('tile', [u, high / 2, v], band(high, .218), cold ? 0xc8e3dd : 0x819589)
    b.box('iron', [u, high, v], band(.053, .25), green)
    b.box('iron', [u, .084, v], band(.168, .254), iron)
  }
  for (const { x, z, yaw, width, sign } of portals) {
    b.place([x, 0, z], yaw, () => {
      b.box('wall', [0, 2.85, 0], [width, .9, .2])
      for (const s of [-1, 1]) {
        b.box('iron', [s * width / 2, 1.2, 0], [.126, 2.4, .31], green, .016)
        b.box('iron', [s * width / 2, .36, 0], [.14, .72, .33], iron)
        for (const h of [.26, 1.32, 2.17]) b.box('iron', [s * width / 2, h, .17], [.036, .044, .04], nickel)
      }
      b.box('iron', [0, 2.37, 0], [width + .12, .12, .32], green, .014)
      b.sign(0, 2.605, .124, 1.28, sign)
    })
  }
  for (const z of [3.8, 8.88, 12.47]) {
    b.box('iron', [7.5, 3.16, z], [2.8, .26, .14], black)
    for (const x of [6.23, 8.77]) {
      b.tube('iron', [x, 3, z], [x, 2.6, z], .014, iron)
    }
    b.box('iron', [7.5, 2.59, z], [2.61, .06, .07], iron)
  }
}

function utility(b: Batch) {
  for (const [x, r, color] of [[6.49, .125, rust], [6.83, .072, iron], [7.91, .084, green], [8.32, .13, iron]]) {
    b.tube('iron', [x, 2.81, .2], [x, 2.81, 13], r, color, r, 14)
    for (const z of [1.8, 3.8, 6.82, 8.88, 10.1, 12.47]) {
      b.tube('iron', [x, 2.81, z - .065], [x, 2.81, z + .065], r + .023, nickel)
      b.tube('iron', [x, 2.81, z - .015], [x, 2.81, z + .015], r + .029, black)
    }
    b.tube('iron', [x, 2.81, 13], [x, 2.81, 13.14], r, color, .01)
  }
  b.tube('iron', [leak.x, 2.82, leak.z], [leak.x, leak.y, leak.z], .042, rust)
  for (const z of [7.34, 11.08]) {
    b.tube('iron', [.22, 2.98, z], [13.8, 2.98, z], .094, rust)
    for (const x of [.76, 3.87, 5.63, 9.45, 12.58]) {
      b.tube('iron', [x, 2.98, z], [x + .08, 2.98, z], .127, iron)
      b.box('iron', [x, 3.16, z], [.05, .28, .04], iron)
    }
  }
  // Locked service grille at the far end.
  b.box('glass', [7.5, 1.34, .31], [2.69, 2.68, .12])
  for (let i = -7; i <= 7; i++) b.tube('iron', [7.5 + .17 * i, 0, .46], [7.5 + .17 * i, 2.69, .46], .02, nickel)
  for (const y of [.1, .94, 1.04, 2.06, 2.7]) b.box('iron', [7.5, y, .47], [2.76, .064, .075], iron)
  b.box('iron', [7.5, .49, .49], [2.46, .94, .06], green)
  b.sign(7.5, 1.62, .52, 1.15, 5)
  for (const [x, z] of [[7.41, 7.22], [3.68, 8.77], [10.57, 6.92], [2.35, 3.72]]) {
    b.box('glass', [x, .004, z], [.47, .008, .39])
    for (let i = -5; i <= 5; i++) b.box('iron', [x + .04 * i, .01, z], [.017, .012, .37], nickel)
  }
  const random = generator(201)
  for (let i = 0; i < 99; i++) {
    const x = 6.25 + random() * 2.46, z = 1 + random() * 11.7
    b.place([x, .003 + random() * .009, z], random() * 6, () =>
      b.box('paper', [0, 0, 0], i % 9 ? [.012 + random() * .071, .009, .03] : [.17, .002, .22],
        i % 9 ? iron : cream))
  }
}

function fixtures(b: Batch) {
  lamps.forEach((pos, i) => {
    const cold = i === 3 || i === 4
    b.place(pos, [half, 0, half, 0, 0, -half, 0][i], () => {
      if (cold) {
        for (const x of [-.57, .57]) b.tube('iron', [x, 0, 0], [x, .74, 0], .012, black)
        b.box('iron', [0, .077, 0], [1.56, .112, .37], green, .025)
        for (const z of [-.073, .073]) b.tube(z > 0 ? 'lit' : 'paper', [-.7, 0, z], [.7, 0, z], .027, 0xb4e1e4)
      } else {
        if (i === 2) b.tube('iron', [0, .275, 0], [0, .97, 0], .018, iron)
        else b.box('iron', [0, .266, -.16], [.09, .065, .46], iron)
        b.tube('iron', [0, .12, 0], [0, .29, 0], .135, black, .072)
        b.tube('iron', [0, .11, 0], [0, .18, 0], .23, green, .104, 18)
        b.tube('lit', [0, -.13, 0], [0, .12, 0], .078, 0xffcb82, .094, 12)
        b.tube('lit', [0, -.169, 0], [0, -.13, 0], .001, 0xffb769, .078)
        for (let j = 0; j < 8; j++) b.place([0, 0, 0], j * Math.PI / 4, () =>
          b.tube('iron', [.102, .13, 0], [.098, -.158, 0], .006, iron))
        b.tube('iron', [0, -.16, 0], [0, -.143, 0], .106, iron)
      }
    })
  })
}

export function structure(b: Batch) {
  shell(b)
  flight(b)
  utility(b)
  fixtures(b)
}
