import { Builder, generator, type Sheet, type Vec } from './asylum.ts'

// The scaffold precedes the asynchronously compiled ward. Track the actual
// parent, since distinct successive halls have the same name.
export function wardAttachment<T extends { name: string }>(mount: (hall: T) => () => void) {
  let current: T | undefined
  let release: (() => void) | undefined
  return (children: readonly T[]) => {
    const hall = children.find(child => child.name === 'Asylum corridor')
    if (hall === current) return
    release?.()
    release = undefined
    current = hall
    if (hall) release = mount(hall)
  }
}

// Shop dimensions in mm, viewed from the control panel (+Z). Linear colours.
const enamel: Vec = [0.36, 0.27, 0.14]
const rim: Vec = [0.22, 0.16, 0.082]
const pipe: Vec = [0.14, 0.118, 0.086]
const steel: Vec = [0.082, 0.078, 0.067]
const zinc: Vec = [0.19, 0.176, 0.146]
const oxide: Vec = [0.085, 0.036, 0.016]
const motor: Vec = [0.032, 0.034, 0.029]
const rubber: Vec = [0.009, 0.009, 0.008]
const cavity: Vec = [0.002, 0.002, 0.002]

class Parts {
  private builder = new Builder(generator(74))
  readonly sheet: Sheet = { position: [], normal: [], color: [], uv: [], index: [] }

  constructor() {
    this.builder.sheets.set('iron', this.sheet)
  }

  private paint(start: number, color: Vec) {
    const { color: colors } = this.sheet
    for (let i = start; i < colors.length; i += 3) {
      colors[i] = color[0]
      colors[i + 1] = color[1]
      colors[i + 2] = color[2]
    }
  }

  box(color: Vec, x: number, y: number, z: number, w: number, h: number, d: number, bevel = 0) {
    const start = this.sheet.color.length
    this.builder.box('iron', [x, y, z], [w, h, d], bevel)
    this.paint(start, color)
  }

  tube(color: Vec, a: Vec, b: Vec, radius: number, end = radius, sides = 10, inward = false) {
    const { normal, index } = this.sheet
    const start = normal.length, first = index.length
    this.builder.tube('iron', a, b, radius, end, sides)
    this.paint(start, color)
    // The filler neck has steep conical shoulders and an inward-facing bore.
    if (radius === end && !inward) return
    const axis = b.map((v, i) => v - a[i])
    const length = Math.hypot(...axis)
    const slope = (radius - end) / length
    const scale = (inward ? -1 : 1) / Math.hypot(1, slope)
    for (let i = start; i < normal.length; i++) {
      normal[i] = (normal[i] + axis[i % 3] * slope / length) * scale
    }
    if (inward) {
      for (let i = first; i < index.length; i += 3) {
        const v = index[i]
        index[i] = index[i + 1]
        index[i + 1] = v
      }
    }
  }

  // Flat end faces, with a sharp normal break from their sleeves.
  disc(color: Vec, x: number, y: number, z: number, r: number, sides = 12, up = false) {
    const s = this.sheet
    const first = s.position.length / 3
    for (let i = 0; i < sides; i++) {
      const t = 2 * Math.PI * i / sides, v = r * Math.sin(t)
      s.position.push(x + r * Math.cos(t), y + (up ? 0 : v), z - (up ? v : 0))
      s.normal.push(0, up ? 1 : 0, up ? 0 : 1)
      s.color.push(...color)
      if (i >= 2) s.index.push(first, first + i - 1, first + i)
    }
  }

  // One uninterrupted bent hoop. Each quadrant has its own bend centre,
  // with straight runs between quadrants sharing the tangent rings.
  hoop(z: number) {
    const s = this.sheet
    const first = s.position.length / 3, sides = 10
    for (let q = 0; q < 4; q++) {
      const cx = q === 0 || q === 3 ? 306 : -306
      const cy = q < 2 ? 483 : 92
      for (let step = 0; step <= 5; step++) {
        const angle = (q + step / 5) * Math.PI / 2
        const dx = Math.cos(angle), dy = Math.sin(angle)
        const base = s.position.length / 3
        const next = q === 3 && step === 5 ? first : base + sides
        for (let i = 0; i < sides; i++) {
          const a = 2 * Math.PI * i / sides, c = Math.cos(a), h = Math.sin(a)
          const r = 49 + 14 * c
          s.position.push(cx + r * dx, cy + r * dy, z + 14 * h)
          s.normal.push(dx * c, dy * c, h)
          s.color.push(...pipe)
          const j = (i + 1) % sides
          s.index.push(base + i, next + i, base + j, next + i, next + j, base + j)
        }
      }
    }
  }

  // Bake the transform into the actual draw data. Keep local millimetres for
  // the wear pattern so it runs continuously around shoulders and corners.
  finish() {
    const { position, normal } = this.sheet
    const local = position.slice()
    for (let i = 0; i < position.length; i += 3) {
      position[i] = -1.94 + local[i + 2] / 1000
      position[i + 1] /= 1000
      position[i + 2] = -1.41 - local[i] / 1000
      const nx = normal[i]
      normal[i] = normal[i + 2]
      normal[i + 2] = -nx
    }
    return { position, normal, color: this.sheet.color, index: this.sheet.index, local }
  }
}

function cage(b: Parts) {
  for (const z of [-194, 194]) {
    b.hoop(z)
    for (const x of [-272, 272]) {
      b.box(rubber, x, 16, z, 78, 32, 52, 6)
      b.box(steel, x, 33, z, 66, 8, 47, 3)
    }
    for (const x of [-307, 307]) {
      b.box(steel, x, 431, z * 0.92, 33, 63, 45, 4)
      b.tube(steel, [x, 431, z], [Math.sign(x) * 355, 431, z], 11)
    }
  }
  for (const x of [-303, 303]) {
    b.box(motor, x, 67, 0, 44, 34, 400, 5)
    b.tube(pipe, [x, 532, -194], [x, 532, 194], 14)
    b.tube(rubber, [x, 532, -102], [x, 532, 102], 18)
    for (const z of [-102, 102]) b.tube(steel, [x, 532, z - 4], [x, 532, z + 4], 19)
  }
  b.box(steel, 0, 89, 0, 632, 22, 306, 5)
}

function tank(b: Parts) {
  b.box(enamel, 0, 446, 0, 628, 138, 344, 23)
  b.box(rim, 0, 396, 0, 635, 9, 350, 4)
  b.box(motor, 0, 378, 0, 577, 13, 313, 5)
  // A pressed lip, deep black gasket and a filler cap below the lip.
  const x = -84
  b.tube(rim, [x, 514, 0], [x, 529, 0], 75, 63, 24)
  b.tube(enamel, [x, 529, 0], [x, 530, 0], 63, 58, 24)
  b.tube(oxide, [x, 530, 0], [x, 515, 0], 58, 56, 24, true)
  b.disc(rubber, x, 516, 0, 59, 24, true)
  b.tube(steel, [x, 516, 0], [x, 522, 0], 49, 47, 12)
  b.disc(zinc, x, 522, 0, 47, 12, true)
  b.box(steel, x, 525, 0, 77, 7, 15, 3)
  // Dark louvres and two pressed strengthening flutes on the tank.
  b.box(motor, 204, 515, -5, 98, 6, 184, 3)
  for (let i = 0; i < 7; i++) b.box(steel, 204, 519, -83 + i * 26, 87, 8, 12, 3)
  for (const a of [-210, 103]) b.box(rim, a, 515, 0, 19, 12, 208, 6)
  // Recessed stamping on the skirt, and a worn identification plate.
  b.box(rim, 0, 446, 172, 233, 59, 5, 2)
  b.box(enamel, 0, 446, 175, 222, 49, 4, 2)
  b.box(steel, -10, 444, 178, 134, 23, 3)
  b.box(zinc, -28, 446, 180, 72, 6, 1)
  for (const a of [-271, 271]) b.disc(steel, a, 454, 173, 7, 6)
}

function engine(b: Parts) {
  // Alternator bell, cooling fins, crankcase and a loop of old copper pipe.
  b.tube(motor, [-302, 205, -36], [-43, 205, -36], 102, 101, 20)
  for (let i = 0; i < 8; i++) {
    const x = -257 + i * 25
    b.tube(steel, [x, 205, -36], [x + 9, 205, -36], 108, 106, 16)
  }
  b.box(motor, 96, 193, -24, 249, 190, 243, 26)
  for (let i = 0; i < 5; i++) b.box(steel, 98, 125 + i * 24, 101, 185, 11, 32, 4)
  b.tube(oxide, [-158, 274, 136], [-119, 138, 142], 7)
  b.tube(oxide, [-119, 138, 142], [-22, 140, 142], 7)
  b.tube(oxide, [-22, 140, 142], [11, 194, 94], 7)
  // Starter housing and slatted end guards visible down the length of the hall.
  for (const side of [-1, 1]) {
    b.box(motor, side * 283, 232, 0, 49, 264, 305, 16)
    b.box(cavity, side * 307, 238, 0, 6, 202, 248, 3)
    for (let i = 0; i < 8; i++) b.box(steel, side * 315, 152 + i * 24, 0, 15, 10, 247, 4)
    for (const z of [-127, 127]) b.box(steel, side * 312, 237, z, 19, 214, 11, 3)
  }
}

function controls(b: Parts, lens: Parts) {
  b.box(rubber, 0, 311, 133, 550, 133, 86, 9)
  b.box(motor, 0, 312, 177, 526, 116, 7, 3)
  for (const x of [-249, 249]) {
    for (const y of [266, 358]) b.disc(zinc, x, y, 181, 5, 6)
  }
  // A pair of shrouded receptacles, a breaker, and a rotary switch.
  for (const x of [66, 174]) {
    b.box(steel, x, 310, 184, 86, 89, 11, 5)
    b.tube(rubber, [x, 310, 189], [x, 310, 204], 37, 35, 16)
    b.disc(zinc, x, 310, 204, 35, 16)
    b.disc(rubber, x, 310, 205, 30, 16)
    for (const dx of [-12, 12]) b.box(cavity, x + dx, 316, 206, 7, 17, 2)
    b.disc(steel, x, 296, 207, 5)
  }
  b.box(steel, -182, 311, 187, 78, 79, 16, 6)
  b.box(rubber, -182, 311, 197, 48, 63, 12, 4)
  b.box(oxide, -182, 321, 205, 37, 32, 12, 4)
  b.disc(zinc, -22, 315, 182, 25)
  b.tube(motor, [-22, 315, 182], [-22, 315, 202], 21, 19)
  b.disc(steel, -22, 315, 202, 19, 10)
  b.box(zinc, -22, 322, 204, 4, 15, 4)
  b.box(zinc, -92, 293, 182, 42, 6, 2)
  b.tube(rubber, [-92, 328, 180], [-92, 328, 199], 21, 16, 12)
  b.disc(steel, -92, 328, 199, 16)
  lens.tube([0.01, 0.29, 0.044], [-92, 328, 199], [-92, 328, 204], 11, 9, 12)
  lens.disc([0.014, 0.66, 0.06], -92, 328, 204, 9)
}

export function buildWardGenerator() {
  const body = new Parts(), lens = new Parts()
  cage(body)
  tank(body)
  engine(body)
  controls(body, lens)
  return { body: body.finish(), lens: lens.finish() }
}
