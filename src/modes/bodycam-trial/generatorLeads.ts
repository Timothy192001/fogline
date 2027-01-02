import { Builder, generator, HALL, type Sheet, type Vec } from './asylum.ts'

// wardGenerator bakes the pose into position, but keeps a parallel attribute
// in shop mm. Average the two 30 mm face rings, not the slots or zinc rims.
export function socketCentres(shop: ArrayLike<number>, position: ArrayLike<number>) {
  if (shop.length !== position.length) return
  const sockets: Vec[] = []
  for (const centre of [66, 174]) {
    let x = 0, y = 0, z = 0, count = 0
    for (let i = 0; i < shop.length; i += 3) {
      if (shop[i + 2] !== 205 || Math.abs(Math.hypot(shop[i] - centre, shop[i + 1] - 310) - 30) > 0.001) continue
      x += position[i]
      y += position[i + 1]
      z += position[i + 2]
      count++
    }
    if (count !== 16 || !Number.isFinite(x + y + z)) return
    sockets.push([x / count, y / count, z / count])
  }
  return sockets
}

export function followGenerator<T extends { name: string }>(mount: (body: T) => (() => void) | undefined) {
  let current: T | undefined
  let release: (() => void) | undefined
  return (children: readonly T[]) => {
    const body = children.find(child => child.name === 'Ward generator')
    if (body === current) return
    release?.()
    current = body
    release = body && mount(body)
  }
}

const radius = 0.011
const boxX = -1.146
const glandZ = HALL.far + 0.091
const rubber: Vec = [0.014, 0.013, 0.011]
const steel: Vec = [0.115, 0.103, 0.081]
const oxide: Vec = [0.083, 0.039, 0.018]

function offset(p: Vec, axis: Vec, d: number): Vec {
  return [p[0] + axis[0] * d, p[1] + axis[1] * d, p[2] + axis[2] * d]
}

function combine(a: Vec, u: number, b: Vec, v: number): Vec {
  return [a[0] * u + b[0] * v, a[1] * u + b[1] * v, a[2] * u + b[2] * v]
}

function cross(a: Vec, b: Vec): Vec {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

function unit(x: number, y: number, z: number): Vec {
  const length = Math.hypot(x, y, z)
  return [x / length, y / length, z / length]
}

// Follow the floor exactly between bends. The looser, wall-side cord
// bows around the plaster chips and ducks back inside both pilaster feet.
export function leadPath([x, y, z]: Vec, wallSide: boolean) {
  const boot: Vec = [x + (wallSide ? 0.019 : 0.032), y - 0.068, z]
  const gland: Vec = [boxX + (wallSide ? -0.054 : 0.054), 0.258, glandZ]
  const points = [boot]
  function bend(b: Vec, c: Vec, d: Vec, steps: number) {
    const a = points[points.length - 1]
    for (let i = 1; i < steps; i++) {
      const t = i / steps, u = 1 - t
      const at = (k: number) => a[k] + t * (3 * u * u * (b[k] - a[k]) + 3 * u * t * (c[k] - a[k]) + t * t * (d[k] - a[k]))
      points.push([at(0), at(1), at(2)])
    }
    points.push(d)
  }
  const floor = (x: number, z: number): Vec => [x, radius, z]
  if (wallSide) {
    bend([boot[0], 0.12, z], floor(-1.722, -1.69), floor(-1.722, -1.84), 14)
    bend(floor(-1.722, -2.14), floor(-1.968, -2.04), floor(-1.944, -2.46), 12)
    bend(floor(-1.92, -2.88), floor(-1.82, -2.95), floor(-1.93, -3.44), 14)
    bend(floor(-2.04, -3.93), floor(-1.807, -3.89), floor(-1.909, -4.49), 15)
    bend(floor(-2.011, -5.09), floor(-2.114, -5.23), floor(-1.956, -5.87), 17)
    bend(floor(-1.798, -6.51), floor(-1.76, -6.49), floor(-1.889, -7.05), 16)
    bend(floor(-2.018, -7.61), floor(-1.685, -7.72), floor(-1.43, -7.8), 13)
    bend([-1.27, radius, -7.85], [gland[0], 0.09, glandZ], gland, 11)
  } else {
    bend([boot[0], 0.09, z], floor(-1.694, -1.49), floor(-1.694, -1.64), 13)
    bend(floor(-1.694, -1.74), floor(-1.694, -1.83), floor(-1.694, -1.93), 5)
    bend(floor(-1.694, -2.03), floor(-1.817, -2.16), floor(-1.776, -2.55), 13)
    bend(floor(-1.735, -2.94), floor(-1.809, -3.11), floor(-1.742, -3.59), 13)
    bend(floor(-1.675, -4.07), floor(-1.862, -4.66), floor(-1.798, -5.13), 19)
    bend(floor(-1.734, -5.6), floor(-1.799, -5.76), floor(-1.742, -6.16), 14)
    bend(floor(-1.685, -6.56), floor(-1.782, -6.87), floor(-1.748, -7.18), 14)
    bend(floor(-1.714, -7.49), floor(-1.501, -7.54), floor(-1.277, -7.66), 11)
    bend([-1.109, radius, -7.75], [gland[0], 0.103, glandZ], gland, 12)
  }
  return points
}

function join(index: number[], start: number, sides: number) {
  for (let i = 0; i < sides; i++) {
    const a = start + i, b = start + (i + 1) % sides
    index.push(a, b, a + sides, b, b + sides, a + sides)
  }
}

export function buildGeneratorLeads(sockets: readonly Vec[]) {
  const sheet: Sheet = { position: [], normal: [], color: [], index: [], uv: [] }
  const { position, normal, color, index } = sheet
  const builder = new Builder(generator(18))
  builder.sheets.set('iron', sheet)
  const roughness: number[] = []
  const random = generator(617)

  function box(at: Vec, size: Vec, bevel: number, paint: Vec) {
    const start = color.length
    builder.box('iron', at, size, bevel)
    color.length = start
    while (color.length < position.length) {
      color.push(...paint)
      roughness.push(0.57 + random() * 0.14)
    }
  }

  // Turn a profile (axial distance, radius in mm). Separate each shoulder
  // for sharp normals and close the end with a flat fan.
  function fitting(at: Vec, axis: Vec, sides: number, paint: Vec, profile: [number, number][], cap = true) {
    const u: Vec = axis[0] ? [0, 1, 0] : [1, 0, 0]
    const v = cross(axis, u)
    for (let j = 1; j < profile.length; j++) {
      const [d, r] = profile[j - 1], [end, outer] = profile[j]
      const start = position.length / 3
      const slope = Math.hypot(end - d, r - outer)
      for (const [depth, width] of [profile[j - 1], profile[j]]) {
        const centre = offset(at, axis, depth / 1000)
        for (let i = 0; i < sides; i++) {
          const angle = 2 * Math.PI * i / sides
          const radial = combine(u, Math.cos(angle), v, Math.sin(angle))
          position.push(...offset(centre, radial, width / 1000))
          normal.push(...combine(radial, (end - d) / slope, axis, (r - outer) / slope))
          color.push(...paint)
          roughness.push(0.43 + random() * 0.16)
        }
      }
      join(index, start, sides)
    }
    if (!cap) return
    const start = position.length / 3
    for (let i = 0; i < sides; i++) {
      const k = (start - sides + i) * 3
      position.push(position[k], position[k + 1], position[k + 2])
      normal.push(...axis)
      color.push(...paint)
      roughness.push(0.58)
      if (i > 1) index.push(start, start + i - 1, start + i)
    }
  }

  function cable(points: Vec[], wallSide: boolean) {
    const sides = 10
    for (let i = 0; i < points.length; i++) {
      const p = points[i]
      const a = points[i - 1] ?? p, b = points[i + 1] ?? p
      const tangent = unit(b[0] - a[0], p[1] === radius ? 0 : b[1] - a[1], b[2] - a[2])
      const side = unit(-tangent[2], 0, tangent[0])
      const down = cross(tangent, side)
      const start = position.length / 3
      // Polish on the raised seam comes and goes with wear. No emission:
      // highlights follow the beam and die in shadow.
      const polish = random() ** 2
      for (let j = 0; j < sides; j++) {
        const angle = 2 * Math.PI * j / sides
        const n = combine(down, Math.cos(angle), side, -Math.sin(angle))
        const [x, y, z] = offset(p, n, radius)
        position.push(x, Math.max(0, y), z)
        normal.push(...n)
        const seam = j === 6 ? 1 : 0
        const tint = (wallSide ? 0.021 : 0.014) * (0.83 + random() * 0.34) + seam * (0.019 + 0.061 * polish)
        color.push(tint, tint * 0.94, tint * 0.82)
        roughness.push(0.63 - 0.23 * polish - 0.11 * seam)
      }
      if (i) join(index, start - sides, sides)
    }
  }

  // Back bears on the raised field of the panel (44 mm proud of plaster).
  box([boxX, 0.416, HALL.far + 0.09], [0.234, 0.212, 0.092], 0.011, [0.055, 0.052, 0.043])
  box([boxX, 0.416, HALL.far + 0.136], [0.237, 0.214, 0.007], 0.003, rubber)
  box([boxX, 0.416, HALL.far + 0.148], [0.244, 0.222, 0.019], 0.007, [0.114, 0.111, 0.084])
  box([boxX, 0.416, HALL.far + 0.158], [0.129, 0.048, 0.005], 0.002, oxide)
  box([boxX, 0.416, HALL.far + 0.161], [0.119, 0.038, 0.003], 0.001, steel)
  box([boxX - 0.01, 0.422, HALL.far + 0.163], [0.078, 0.005, 0.002], 0, rubber)
  box([boxX - 0.022, 0.409, HALL.far + 0.163], [0.054, 0.003, 0.002], 0, rubber)
  for (const x of [-0.099, 0.099]) {
    for (const y of [0.328, 0.504]) {
      fitting([boxX + x, y, HALL.far + 0.157], [0, 0, 1], 6, steel, [[0, 8], [4, 8], [6, 6]])
    }
  }

  sockets.forEach((socket, i) => {
    const points = leadPath(socket, i === 1)
    const boot = points[0], gland = points[points.length - 1]
    fitting(socket, [1, 0, 0], 16, rubber, [
      [-1, 28], [5, 30], [9, 30], [11, 26], [15, 26], [16, 28], [19, 28], [20, 26],
      [23, 26], [24, 28], [27, 28], [28, 26], [31, 26], [32, 28], [35, 28], [36, 26],
      [38, 26], [44, 23], [47, 18],
    ])
    fitting(offset(boot, [0, 1, 0], 0.054), [0, -1, 0], 12, rubber, [
      [0, 18], [19, 18], [22, 14], [26, 14], [26, 16], [30, 16], [32, 14],
      [36, 14], [36, 15], [40, 15], [42, 13], [53, 13], [54, 12],
    ])
    fitting(gland, [0, 1, 0], 12, rubber, [[0, 10], [0, 13], [6, 16], [32, 16]], false)
    fitting(gland, [0, 1, 0], 6, steel, [[21, 15], [21, 19], [25, 24], [43, 24], [47, 21], [54, 21]], false)
    cable(points, i === 1)
  })
  return { position, normal, color, roughness, index }
}
