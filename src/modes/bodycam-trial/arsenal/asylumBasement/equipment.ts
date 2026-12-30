import { generator, type Vec } from '../../asylum.ts'
import { Batch, black, brass, cream, green, half, iron, nickel, rust } from './batch.ts'
import { boilers, washers } from './layout.ts'

const turn = 2 * Math.PI
// Fronts point along +Z in the machine's local frame.
function wheel(b: Batch, centre: Vec, r: number, color: number, spokes: number) {
  b.place(centre, 0, () => {
    const sides = 20
    for (let i = 0; i < sides; i++) {
      const point = (a: number): Vec => [r * Math.sin(a), r * Math.cos(a), 0]
      b.tube('iron', point(i * turn / sides), point((i + 1) * turn / sides), .016, color, .016, 6)
    }
    for (let i = 0; i < spokes; i++) {
      const a = i * turn / spokes
      b.tube('iron', [0, 0, 0], [r * Math.sin(a), r * Math.cos(a), 0], .011, color)
    }
  })
}

function dial(b: Batch, x: number, y: number, z: number, angle: number) {
  b.tube('iron', [x, y, z], [x, y, z + .088], .156, brass, .156, 20)
  b.tube('paper', [x, y, z + .08], [x, y, z + .084], .147, 0xfff2cb, .001, 20)
  for (let i = -6; i <= 6; i++) b.place([x, y, z + .086], 0, () =>
    b.box('iron', [0, .119, 0], [.008, i % 2 ? .012 : .025, .005], i < -3 ? rust : black), i * .37)
  b.place([x, y, z + .091], 0, () => b.box('iron', [0, .04, 0], [.009, .14, .007], black), angle)
}

function boilerRoom(b: Batch) {
  for (const z of boilers) b.place([1.49, 0, z], half, () => {
    b.box('ceiling', [0, .1, 0], [2.31, .2, 2.42], 0xb7a497, .04)
    b.tube('iron', [0, .18, 0], [0, 2.37, 0], 1.03, z < 8 ? 0x77432d : green, 1.03, 28)
    b.tube('iron', [0, 2.37, 0], [0, 2.61, 0], 1.03, iron, .26, 28)
    b.tube('iron', [0, 2.6, 0], [0, 3.3, 0], .266, black, .266, 18)
    for (const y of [.24, .94, 2.28]) {
      b.tube('iron', [0, y, 0], [0, y + .087, 0], 1.055, iron, 1.055, 28)
      for (let i = -5; i <= 5; i++) b.place([0, y + .043, 0], i * turn / 28, () =>
        b.box('iron', [0, 0, 1.06], [.045, .046, .036], nickel))
    }
    // Cast-iron firebox with a sunken inspection door and narrow ember slits.
    b.box('iron', [0, .6, .999], [.94, .68, .226], black, .054)
    b.box('iron', [0, .6, 1.123], [.78, .54, .091], iron, .033)
    for (let i = -3; i <= 3; i++) b.box(z < 8 ? 'glass' : 'lit', [i * .082, .504, 1.17], [.032, .124, .008], 0xa5390c)
    b.box('iron', [0, .727, 1.22], [.51, .053, .08], nickel, .014)
    for (const x of [-.21, .21]) b.box('iron', [x, .727, 1.19], [.05, .062, .08], nickel)
    b.tube('iron', [0, 1.47, 1], [0, 1.47, 1.35], .083, brass, .049)
    wheel(b, [0, 1.47, 1.31], .28, 0x9c2a16, 6)
    dial(b, 0, 2, 1.025, z < 8 ? -.93 : .41)
    for (const s of [-1, 1]) {
      const x = s * .76
      b.tube('iron', [x, .27, .89], [x, 3.28, .89], .055, brass)
      for (const y of [.32, 1.06, 2.31, 2.87]) b.tube('iron', [x, y, .89], [x, y + .09, .89], .085, iron)
      b.tube('iron', [x, 1.36, .89], [x, 1.36, 1.13], .032, nickel)
      wheel(b, [x, 1.36, 1.11], .123, rust, 4)
    }
  })
  b.place([5.81, 0, 7.22], -half, () => {
    for (let i = -2; i <= 2; i++) {
      const x = i * .622
      b.tube('iron', [x, 0, .41], [x, 2.98, .41], .092, i % 2 ? iron : rust)
      b.tube('iron', [x, 1.2, .4], [x, 1.2, .656], .075, brass)
      wheel(b, [x, 1.2, .665], .18, rust, 5)
      dial(b, x, 1.77, .465, i * .4)
    }
  })
  b.place([4.71, 0, 13], Math.PI, () => bench(b, false))
}

function bench(b: Batch, linen: boolean) {
  for (const x of [-1, 1]) for (const z of [.12, .71]) b.box('iron', [x, .44, z], [.067, .88, .064], green)
  b.box('wood', [0, .91, .42], [2.24, .094, .82], 0xffffff, .018)
  b.box('wood', [0, .24, .42], [2.15, .054, .82])
  for (let i = 0; i < 8; i++) {
    const x = i * .24 - .83, y = .178 - (i % 3) * .03
    b.tube('iron', [x, .96, .33], [x, .96 + y, .33], .078, i % 2 ? iron : green)
    b.tube('iron', [x, .96 + y, .33], [x, .99 + y, .33], .078, nickel, .025)
    b.tube('iron', [x, .99 + y, .33], [x, 1.031 + y, .33], .026, black)
  }
  if (linen) for (const x of [-.74, 0, .74]) towels(b, x, .27, .45, 4)
}

function towels(b: Batch, x: number, y: number, z: number, count: number) {
  for (let i = 0; i < count; i++) b.place([x, y + .054 + .101 * i, z], .074 * Math.sin(i * 9), () => {
    b.box('paper', [0, 0, 0], [.595, .106, .436], i % 3 ? cream : 0x98a59d, .045)
    b.box('paper', [0, -.012, .202], [.52, .028, .041], 0xd8d1bb, .012)
  })
}

function laundry(b: Batch) {
  for (const z of washers) b.place([.89, 0, z], half, () => {
    b.box('iron', [0, .79, 0], [1.379, 1.58, 1.22], cream, .051)
    b.box('iron', [0, .13, .604], [1.29, .18, .056], iron)
    b.box('iron', [0, 1.391, .609], [1.284, .249, .057], green, .013)
    b.box('glass', [-.34, 1.39, .64], [.42, .111, .02])
    for (let i = 0; i < 4; i++) b.tube('iron', [.1 + i * .13, 1.38, .62], [.1 + i * .13, 1.38, .704], .041, i ? nickel : rust, .029)
    const drum = (r: number, end: number, from: number, to: number, c: number) =>
      b.tube('iron', [0, .762, from], [0, .762, to], r, c, end, 28)
    drum(.491, .456, .601, .701, iron)
    drum(.461, .402, .699, .743, nickel)
    drum(.408, .34, .742, .739, black)
    b.tube('glass', [0, .762, .738], [0, .762, .78], .348, 0xc8ffff, .001, 28)
    wheel(b, [0, .762, .75], .368, nickel, 0)
    for (const s of [-1, 1]) b.box('iron', [s * .477, .762, .689], [.104, .196, .133], nickel, .023)
    b.tube('iron', [0, 1.55, -.33], [0, 3.3, -.33], .116, iron)
  })
  b.place([3.44, 0, .2], 0, () => bench(b, true))
  for (const y of [1.43, 2.03]) {
    b.box('wood', [3.52, y, .49], [3.3, .061, .6])
    for (let i = 0; i < 5; i++) towels(b, 2.21 + i * .652, y + .03, .526, i % 3 + 2)
  }
  b.place([5.32, 0, 4.433], -.12, () => {
    b.box('paper', [0, .54, 0], [.89, .742, .74], 0x988b6c, .08)
    for (const x of [-.46, .46]) for (const z of [-.37, .37]) {
      b.tube('iron', [x, .1, z], [x, .98, z], .026, nickel)
      b.box('iron', [x, .084, z], [.08, .154, .14], black, .031)
    }
    for (const z of [-.37, .37]) b.tube('iron', [-.46, .96, z], [.46, .96, z], .03, nickel)
    towels(b, .08, .9, -.07, 2)
  })
}

function morgue(b: Batch) {
  // Deep refrigerated cabinet, with one tray left out on its rails.
  b.box('iron', [11.44, 1.23, 1.29], [4.65, 2.46, 2.14], 0x393c38)
  b.box('iron', [11.44, 2.42, 1.38], [4.65, .112, 2.31], green, .012)
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
    const x = 9.78 + 1.11 * i, y = .5 + .733 * j
    b.box('iron', [x, y, 2.372], [1.073, .708, .063], nickel, .018)
    if (i === 0 && j === 1) {
      b.box('glass', [x, y, 2.419], [.994, .63, .03])
      b.box('iron', [x, y - .255, 3.124], [.95, .075, 1.428], nickel, .016)
      for (const s of [-1, 1]) b.box('iron', [x + s * .448, y - .19, 3.124], [.038, .108, 1.432], green)
      continue
    }
    b.box('iron', [x, y, 2.421], [1.001, .636, .103], i % 2 ? 0x878d87 : 0x78837e, .036)
    b.box('iron', [x, y + .105, 2.48], [.284, .128, .02], brass)
    b.box('paper', [x, y + .105, 2.494], [.249, .098, .009], cream)
    b.box('iron', [x, y - .083, 2.56], [.344, .046, .048], nickel, .011)
    for (const s of [-1, 1]) {
      b.box('iron', [x + s * .14, y - .083, 2.51], [.046, .056, .11], iron)
      b.box('iron', [x - .47, y + s * .196, 2.46], [.074, .126, .061], iron)
    }
    b.box('iron', [x + .39, y, 2.505], [.086, .204, .077], iron, .008)
  }
  b.place([12.23, 0, 5.4], 0, () => {
    b.box('iron', [0, .86, 0], [.91, .108, 2.17], nickel, .042)
    for (const s of [-1, 1]) {
      b.box('iron', [s * .435, .933, 0], [.036, .051, 2.09], green)
      for (let i = 0; i < 8; i++) b.box('iron', [s * .241, .916, i * .21 - .72], [.343, .008, .024], iron)
      b.box('iron', [0, .776, .72 * s], [.78, .071, .065], iron)
      for (const x of [-.34, .34]) {
        b.tube('iron', [x, .14, s * .72], [x, .8, s * .72], .03, nickel)
        b.tube('iron', [x, .21, s * .72], [x, .76, -s * .72], .022, iron)
        b.tube('iron', [x - .031, .097, s * .72], [x + .031, .097, s * .72], .095, black)
      }
    }
    towels(b, 0, .916, -.768, 1)
  })
  b.place([11.45, 0, 8.4], Math.PI, () => {
    for (let i = -2; i <= 2; i++) {
      const x = i * .879
      b.box('iron', [x, 1.084, .308], [.851, 2.16, .608], green, .02)
      b.box('iron', [x, 1.113, .622], [.778, 1.971, .041], 0x798880, .016)
      for (let j = 0; j < 5; j++) b.box('iron', [x, 1.902 - .055 * j, .65], [.461, .022, .031], black)
      b.box('iron', [x - .26, 1.071, .679], [.052, .242, .061], nickel, .012)
    }
  })
}

function workshop(b: Batch) {
  const random = generator(45)
  b.place([13.8, 0, 12.43], -half, () => {
    for (let i = -2; i <= 2; i++) {
      const x = i * 1.11
      b.box('iron', [x, 1.28, .28], [1.031, 1.796, .544], i % 2 ? green : iron, .035)
      b.box('iron', [x, 1.3, .566], [.955, 1.68, .062], 0x757962, .021)
      b.box('glass', [x, 1.834, .608], [.633, .223, .048])
      for (let k = -2; k <= 2; k++) {
        const u = x + k * .152
        b.tube('iron', [u, 2.17, .23], [u, 3.3, .23], .034, iron)
        b.box('iron', [u, 1.31, .636], [.119, .466, .069], black)
        b.box('iron', [u, 1.2 + random() * .22, .696], [.089, .107, .112], brass)
      }
      for (let j = 0; j < 6; j++) b.box('iron', [x, .704 + j * .045, .602], [.56, .024, .036], iron)
    }
  })
  b.place([11.51, 0, 8.61], 0, () => {
    bench(b, false)
    b.sign(0, 1.88, .03, 1.2, 6)
    for (let i = 0; i < 8; i++) {
      const x = -.78 + .22 * i
      b.box('iron', [x, 1.406, .07], [.044, .318, .052], nickel)
      b.box('iron', [x, 1.554, .07], [.118, .071, .056], brass)
    }
  })
  b.place([11.76, 0, 15.8], Math.PI, () => bench(b, false))
}

export function equipment(b: Batch) {
  boilerRoom(b)
  laundry(b)
  morgue(b)
  workshop(b)
}
