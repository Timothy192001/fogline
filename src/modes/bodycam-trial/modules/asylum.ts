import * as T from 'three'
import { asylumBatch } from '../asylumBatch.ts'
import {
  asylumRandom, balcony, benches, cabinets, counter, galleryY as level, gates, landings,
  moveAsylum, parquet, pillars, rails, stair, walls, ward, type Rect,
} from '../asylumLayout.ts'

type Batch = ReturnType<typeof asylumBatch>
const pi = Math.PI, east = pi / 2, west = -east
const white = 0xffffff, wood = 0xdac3aa, dark = 0x876f60, edge = 0xffe3bf
const iron = 0x3f4943, bronze = 0xae8450
const midX = (r: Rect) => (r.x0 + r.x1) / 2
const midZ = (r: Rect) => (r.z0 + r.z1) / 2

// Local +Z points into the room. The same millwork fits all four elevations.
function front(b: Batch, x: number, y: number, z: number, yaw: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  return (mat: Parameters<Batch['box']>[0], color: number,
    u: number, v: number, depth: number, w: number, h: number, d: number, solid = false, roll = 0) =>
    b.box(mat, color, x + c * u + s * depth, y + v, z - s * u + c * depth, w, h, d, yaw, solid, roll)
}

function shell(b: Batch) {
  const { box } = b
  function slab(r: Rect, y: number, finish: 'stone' | 'parquet' | 'plaster') {
    box(finish, white, midX(r), y - 0.1, midZ(r), r.x1 - r.x0, 0.2, r.z1 - r.z0, 0, true)
  }
  for (const r of parquet) slab(r, 0, 'parquet')
  slab(ward, 0, 'stone')
  for (const r of balcony) {
    slab(r, level, 'parquet')
    slab(r, level - 0.2, 'plaster')
  }
  slab(landings[0], level, 'parquet')
  slab(landings[1], 0, 'parquet')
  slab(ward, level, 'plaster')
  slab(parquet[1], level, 'plaster')
  slab(parquet[0], level * 2, 'plaster')
  slab({ ...landings[0], z1: landings[1].z1 }, level * 2, 'plaster')

  for (const r of walls) {
    const side = r.x0 === r.x1, width = side ? r.z1 - r.z0 : r.x1 - r.x0
    const yaw = side ? (r.x0 === -5 || r.x0 === -1.6 ? east : west)
      : (r.z0 === -12 || r.z0 === -23 || r.z0 === -9.8 ? 0 : pi)
    const face = front(b, midX(r), r.y, midZ(r), yaw)
    face(r.tile ? 'tile' : 'paper', white, 0, level / 2, 0, width, level, 0.14, true)
    const count = Math.round(width / 0.84)
    const pitch = width / count
    face('oak', wood, 0, 0.565, 0.083, width, 1.13, 0.042)
    for (let i = 0; i < count; i++) {
      const u = -width / 2 + (i + 0.5) * pitch
      face('oak', dark, u, 0.58, 0.109, pitch - 0.091, 0.85, 0.019)
      face('oak', wood, u, 0.58, 0.122, pitch - 0.139, 0.786, 0.022)
      face('oak', edge, u, 0.944, 0.136, pitch - 0.15, 0.02, 0.014)
      if (i % 4 === 0) {
        face('oak', dark, u - pitch / 2, 1.77, 0.1, 0.125, 3.54, 0.12)
        face('oak', wood, u - pitch / 2, 1.77, 0.16, 0.074, 3.54, 0.027)
      }
    }
    for (const [v, h, d, color] of [
      [0.07, 0.14, 0.173, dark], [0.15, 0.03, 0.15, edge], [1.04, 0.05, 0.148, dark],
      [1.115, 0.074, 0.172, edge], [3.3, 0.057, 0.11, dark], [3.36, 0.075, 0.149, wood],
      [3.44, 0.084, 0.194, edge],
    ]) face('oak', color, 0, v, d / 2 + 0.02, width, h, d)
    if (r.x0 === 3 && side) {
      // The stair side of the partition is plastered down to the stringer.
      face('plaster', 0xb9b3a3, 0, level / 2, -0.077, width, level, 0.01)
    }
  }
  for (const z of [-12, 4]) box('oak', dark, 0, 3.43, z, 3.2, 0.36, 0.21, 0, true)
  for (const r of pillars) {
    const x = midX(r), z = midZ(r)
    box('iron', iron, x, 1.7, z, 0.15, 3.4, 0.15, 0, true)
    for (const [y, w, h] of [[0.25, 0.24, 0.5], [0.54, 0.28, 0.09], [3, 0.21, 0.16],
      [3.12, 0.27, 0.09], [3.23, 0.36, 0.14], [3.34, 0.45, 0.1]]) {
      box('iron', iron, x, y, z, w, h, w)
    }
    for (const sign of [-1, 1]) box('iron', iron, x, 3.05, z + sign * 0.35, 1, 0.07, 0.085, west, false, sign * 0.72)
  }
}

function galleries(b: Batch) {
  const { box, tube, orb } = b
  for (const r of rails) {
    const yaw = r.x0 === r.x1 ? west : 0
    const run = r.x1 - r.x0 + r.z1 - r.z0
    const face = front(b, midX(r), level, midZ(r), yaw)
    face('oak', wood, 0, -0.18, 0, run, 0.4, 0.19)
    for (const h of [-0.34, -0.05, 0.05, 0.96, 1.045]) face('oak', h === 1.045 ? edge : dark,
      0, h, 0, run, 0.075, 0.22, h === 0.96)
    const n = Math.ceil(run / 0.175)
    for (let i = 0; i <= n; i++) {
      const u = run * (i / n - 0.5)
      const x = midX(r) + u * Math.cos(yaw), z = midZ(r) - u * Math.sin(yaw)
      if (i % 9 === 0 || i === n) {
        face('oak', wood, u, 0.57, 0, 0.135, 1.14, 0.135)
        face('oak', edge, u, 1.14, 0, 0.175, 0.075, 0.175)
        orb('brass', bronze, x, level + 1.23, z, 0.115)
      } else {
        face('oak', wood, u, 0.5, 0, 0.043, 0.86, 0.043)
        tube('oak', wood, x, level + 0.38, z, 0.055, 0.33, 0.51)
        tube('oak', edge, x, level + 0.66, z, 0.046, 0.065)
      }
    }
  }
  const rise = level / stair.steps, depth = (stair.bottom - stair.top) / stair.steps
  for (let i = 0; i < stair.steps; i++) {
    const y = (i + 1) * rise, z = stair.bottom - (i + 0.5) * depth
    box('oak', wood, 4.2, y / 2, z, 2.4, y, depth, 0, true)
    box('oak', edge, 4.2, y - 0.02, z + depth / 2, 2.4, 0.04, 0.056)
    if (i % 3 === 0) for (const x of [3.22, 5.18]) tube('iron', iron, x, y + 0.425, z, 0.025, 0.85)
  }
  for (const x of [3.22, 5.18]) {
    for (const v of [0.18, 0.97]) box('oak', edge, x, level / 2 + v, -4.3,
      Math.hypot(level, 6.6), 0.085, 0.088, east, false, Math.atan2(level, 6.6))
  }
}

function openings(b: Batch) {
  // Recessed glazing backed by a nearly black silvered surface.
  function arch(x: number, y: number, z: number, yaw: number, door = false) {
    const face = front(b, x, y, z, yaw)
    const foot = door ? 0 : 1.18, spring = 2.28, r = door ? 0.88 : 0.61
    face('glass', 0x192122, 0, (foot + spring) / 2, 0.19, r * 2, spring - foot, 0.04)
    for (const s of [-1, 1]) {
      face('oak', dark, s * r, (foot + spring) / 2, 0.195, 0.163, spring - foot, 0.16)
      face('oak', edge, s * r, (foot + spring) / 2, 0.274, 0.08, spring - foot, 0.022)
    }
    for (let i = 0; i < 16; i++) {
      const angle = (i + 0.5) * pi / 16
      const u = r * Math.cos(angle), v = r * Math.sin(angle)
      face('oak', wood, u, spring + v, 0.21, 0.151, r * 0.227, 0.14, false, angle)
      const dx = ((i + 0.5) / 8 - 1) * r
      const h = Math.sqrt(r * r - dx * dx)
      face('glass', 0x192122, dx, spring + h / 2, 0.19, r / 8, h, 0.04)
      if (i % 3 === 1) face('iron', iron, dx, spring + h / 2, 0.224, 0.026, h, 0.03)
    }
    for (const v of [foot, spring, 1.73]) face('oak', wood, 0, v, 0.226, r * 2, 0.059, 0.063)
    if (door) {
      for (const s of [-1, 1]) {
        face('oak', wood, s * r * 0.5, 0.5, 0.219, r - 0.05, 1, 0.059)
        face('oak', dark, s * r * 0.5, 0.51, 0.251, r - 0.18, 0.75, 0.025)
        face('oak', wood, s * 0.048, 1.14, 0.243, 0.09, 2.28, 0.052)
        face('brass', bronze, s * 0.139, 1.09, 0.291, 0.052, 0.32, 0.06)
        face('oak', wood, s * 0.448, 1.63, 0.24, 0.034, 1.26, 0.038)
      }
    } else {
      for (let i = -3; i <= 3; i++) face('iron', 0x6c736b, i * 0.15, 1.73, 0.247, 0.026, 1.1, 0.04)
      face('oak', edge, 0, 1.19, 0.218, 1.51, 0.084, 0.26)
    }
  }
  for (const z of [-10.4, -7.2, -4.1, -0.75, 2.6]) {
    arch(-5, 0, z, east, z === -10.4)
    arch(-5, level, z, east)
  }
  arch(0, 0, -23, 0, true)
  arch(0, 0, 12, pi, true)
  arch(3, 0, -3, west, true)
  arch(3, level, -5.8, west, true)
  arch(0, level, -12, 0, true)
  arch(-2.8, level, 4, pi, true)
  arch(1.6, 0, -19.6, west)
  arch(-1.6, 0, -15.8, east)
  arch(1.6, 0, 8.9, west)

  for (const r of gates) {
    const face = front(b, midX(r), 0, midZ(r), 0)
    const w = r.x1 - r.x0
    for (let i = 0; i < 6; i++) face('iron', iron, w * (i / 5 - 0.5), 1.635, 0, 0.04, 3.27, 0.055, true)
    for (const y of [0.1, 1.01, 2.51, 3.25]) face('iron', iron, 0, y, 0, w, 0.083, 0.09)
    face('iron', iron, 0, 0.55, 0, w, 0.84, 0.032)
    if (r.x0 > 0) {
      b.box('iron', iron, 0, 2.51, midZ(r), 1.92, 0.083, 0.096)
      for (let i = -7; i <= 7; i++) b.box('iron', iron, i * 0.126, 2.91, midZ(r), 0.031, 0.76, 0.044)
    }
  }
}

function furnishings(b: Batch) {
  const { box, sheet } = b
  for (const r of counter) {
    const w = r.x1 - r.x0, d = r.z1 - r.z0
    box('oak', wood, midX(r), 0.53, midZ(r), w, 1.06, d, 0, true)
    box('oak', edge, midX(r), 1.075, midZ(r), w + 0.08, 0.07, d + 0.08)
    box('oak', dark, midX(r), 0.09, midZ(r), w + 0.045, 0.18, d + 0.045)
    for (const side of [-1, 1]) {
      for (const y of [0.22, 0.96]) box('oak', dark, midX(r) + side * w / 2, y, midZ(r), 0.04, 0.052, d)
      for (let i = 0; i <= Math.ceil(d); i++) box('oak', dark, midX(r) + side * w / 2, 0.59,
        r.z0 + i * d / Math.ceil(d), 0.04, 0.75, 0.068)
    }
  }
  for (const r of cabinets) {
    const face = front(b, -5, 0, midZ(r), east)
    const n = Math.round((r.z1 - r.z0) / 0.6)
    face('oak', dark, 0, 0.69, 0.36, n * 0.6, 1.38, 0.43, true)
    for (let i = 0; i < n; i++) for (let j = 0; j < 5; j++) {
      const x = 0.6 * (i - (n - 1) / 2), y = 0.22 + j * 0.25
      const offset = i === j && j % 2 ? 0.135 : 0
      face('oak', wood, x, y, 0.52 + offset, 0.57, 0.227, 0.18)
      face('brass', bronze, x, y + 0.033, 0.618 + offset, 0.152, 0.064, 0.021)
      face('scrap', 0x938976, x, y + 0.033, 0.63 + offset, 0.121, 0.042, 0.006)
      face('iron', iron, x, y - 0.041, 0.65 + offset, 0.19, 0.023, 0.047)
    }
  }
  for (const r of benches) {
    const face = front(b, midX(r), 0, midZ(r), midX(r) > 0 ? west : east)
    face('oak', wood, 0, 0.47, 0.06, 1.87, 0.077, 0.49, true)
    for (let i = 0; i < 3; i++) face('oak', wood, 0, 0.65 + i * 0.151, -0.141, 1.87, 0.128, 0.048)
    for (const x of [-0.82, 0.82]) {
      for (const z of [-0.118, 0.254]) face('iron', iron, x, 0.35, z, 0.041, 0.7, 0.043)
      face('iron', iron, x, 0.7, 0.07, 0.049, 0.052, 0.46)
      face('iron', iron, x, 0.52, -0.11, 0.046, 1.04, 0.05)
    }
  }

  const paintings = [
    [3, 1.99, -5.99, west], [-1.6, 2.01, -13.85, east], [1.6, 2.11, -15.81, west],
    [1.6, 1.97, 6.43, west], [-1.6, 2.04, 10.2, east], [-1.6, 2, -20.6, east],
    [-3.1, 2.12, -12, 0], [-2.65, level + 2, -12, 0], [5.4, 4.72, -5.5, west],
    [3, level + 2, -1.38, west], [-3.24, 2.14, 4, pi],
  ]
  paintings.forEach(([x, y, z, yaw], i) => {
    const face = front(b, x, y, z, yaw)
    face('oak', dark, 0, 0, 0.19, 1.29, 0.94, 0.077)
    face('brass', bronze, 0, 0, 0.231, 1.215, 0.872, 0.041)
    face('linen', 0xb7a688, 0, 0, 0.254, 1.176, 0.833, 0.009)
    sheet('canvas', white, x + Math.sin(yaw) * 0.26, y, z + Math.cos(yaw) * 0.26, 1.042, 0.703, yaw, 0, i % 2)
  })
}

function wreckage(b: Batch) {
  const random = asylumRandom(1492)
  const { box, sheet } = b
  function paper(x: number, y: number, z: number) {
    const angle = random() * 2 * pi
    box('scrap', random() > 0.45 ? 0xb8af97 : 0x827660, x, y, z, 0.21, 0.002, 0.294, angle)
    const form = front(b, x, y, z, angle)
    for (let i = 0; i < 6; i++) form('scrap', 0x594e3c, 0, 0.0015, i * 0.017 - 0.09, 0.06 + random() * 0.102, 0.001, 0.006)
  }
  for (let i = 0; i < 13; i++) paper(-2.25 + random() * 0.38, 1.112 + i * 0.0025, -2.5 - random() * 3.7)
  for (const [x, z, y] of [
    [-0.55, -2.2, 0], [1.8, -4.2, 0], [-1, -8.3, 0], [-3, -9.4, 0], [0, -11, 0],
    [0.1, -14, 0], [-0.3, -19.5, 0], [0.33, 5.7, 0], [0.3, 9.8, 0], [2, -3, level], [-1, -10.8, level],
  ]) {
    for (let i = 0; i < 34; i++) {
      const px = x + (random() - 0.5) * 1.75, pz = z + (random() - 0.5) * 2.55
      if (i < 6) paper(px, y + 0.004 + i * 0.0025, pz)
      else if (i < 10) box('oak', wood, px, y + 0.016 + 0.003 * (i - 6), pz,
        random() * 0.82 + 0.29, 0.024, 0.04 + random() * 0.087, random() * pi)
      else box('scrap', i % 2 ? 0x847e70 : 0x3d3832, px, y + 0.013, pz,
        random() * 0.11 + 0.023, 0.024, random() * 0.09, random() * pi, false, random() * 0.45)
    }
  }
  for (const [x, z, size, yaw, blood] of [
    [-0.4, -4.48, 3.4, 0.9, 1], [0.1, -3.32, 1.1, 1.1, 1], [0.6, -8.8, 3.6, 0, 0],
    [0, -14.9, 4.2, 1.8, 0], [0.35, -18.7, 3.2, 1.4, 1], [-0.33, -19.65, 0.9, 0, 1],
    [-0.29, 8.9, 3, 1, 1], [-3, 1.21, 2, 0.33, 0],
  ]) sheet(blood ? 'blood' : 'water', white, x, 0.002, z, size, size * 0.74, yaw, -east)
}

function practicals(b: Batch, root: T.Group, lights: T.PointLight[]) {
  const { tube, orb } = b
  function light(x: number, y: number, z: number, strength: number, range: number) {
    const lamp = new T.PointLight(0xffd598, strength, range, 2)
    lamp.position.set(x, y, z)
    lights.push(lamp)
    root.add(lamp)
  }
  for (const z of [-2.12, -6.95]) {
    const x = -2.23
    tube('brass', bronze, x, 1.14, z, 0.145, 0.055, 0.75)
    orb('oak', edge, x, 1.33, z, 0.16, 0.31)
    tube('brass', bronze, x, 1.37, z, 0.036, 0.39)
    tube('lit', 0xffefbc, x, 1.68, z, 0.236, 0.286, 0.67)
    for (const y of [1.53, 1.82]) tube('brass', bronze, x, y, z, y < 1.6 ? 0.239 : 0.164, 0.013)
    light(x, 1.66, z, 2.7, 4.8)
  }
  for (const [x, y, z, yaw] of [
    [3, 2.2, -1.52, west], [3, 2.18, -9.25, west], [-1.6, 2.16, -18.53, east],
    [1.6, 2.26, 5.06, west], [5.4, 4.08, -3.82, west], [-4.31, level + 2.01, -12, 0],
  ]) {
    const face = front(b, x, y, z, yaw)
    face('brass', bronze, 0, -0.22, 0.186, 0.127, 0.43, 0.079)
    face('iron', iron, 0, -0.276, 0.298, 0.053, 0.06, 0.312)
    const px = x + Math.sin(yaw) * 0.42, pz = z + Math.cos(yaw) * 0.42
    tube('brass', bronze, px, y - 0.164, pz, 0.042, 0.255)
    tube('brass', bronze, px, y - 0.05, pz, 0.052, 0.093, 2.9)
    tube('lit', 0xffedb1, px, y + 0.06, pz, 0.148, 0.13, 1.15)
    light(px, y + 0.136, pz, 4.9, 4.55)
  }
  for (const [x, y, z] of [[-1.46, 5.23, -3], [-1.46, 5.23, -8.03], [0, 2.69, 9.84]]) {
    const high = y > level, top = (high ? 2 : 1) * level - 0.2
    tube('iron', iron, x, (y + top) / 2, z, 0.021, top - y)
    orb('brass', bronze, x, y, z, 0.24, 0.43)
    for (let i = 0; i < 8; i++) {
      const a = pi * i / 4, dx = Math.cos(a), dz = -Math.sin(a)
      tube('brass', bronze, x + dx * 0.31, y - 0.043, z + dz * 0.31, 0.024, 0.57, 1, a, 1.73)
      tube('brass', bronze, x + dx * 0.57, y + 0.034, z + dz * 0.57, 0.031, 0.218, 1.9)
      orb(high ? 'lit' : 'linen', high ? 0xffbe77 : 0x887762, x + dx * 0.57, y + 0.23, z + dz * 0.57, 0.083, 0.175)
      orb('brass', bronze, x + dx * 0.36, y - 0.135, z + dz * 0.36, 0.067, 0.172)
    }
    if (high) light(x, y + 0.38, z, 4.2, 5.1)
  }
}

export function buildAsylum() {
  const root = new T.Group()
  root.name = 'Asylum'
  const lights: T.PointLight[] = []
  const b = asylumBatch(root)
  function dispose() {
    root.removeFromParent()
    for (const lamp of lights) lamp.dispose()
    b.dispose()
  }
  try {
    shell(b)
    galleries(b)
    openings(b)
    furnishings(b)
    wreckage(b)
    practicals(b, root, lights)
    b.finish()
    return { root, lights, dispose }
  } catch (error) {
    dispose()
    throw error
  }
}

// Structural subset of the trial API. The environment can be previewed
// independently, with either the host beam or the shadowed flashlight.
interface AsylumHost {
  scene: T.Scene
  camera: T.Camera
  state: {
    lights: T.Light[]
    player: { position: T.Vector3, velocity: T.Vector3, stride: number, speed: number, height: number }
  }
  register(hooks: {
    replaces: 'corridor'
    order: number
    onInit(): void
    onUpdate(dt: number): void
    dispose(): void
  }): void
}

export function registerBodycamModule(api: AsylumHost) {
  let building: ReturnType<typeof buildAsylum> | undefined
  const { player, lights } = api.state
  const previous = new T.Vector3()
  api.register({
    replaces: 'corridor',
    order: -200, // after host movement, before the chest camera
    onInit() {
      building = buildAsylum()
      api.scene.add(building.root)
      lights.push(...building.lights)
      previous.copy(player.position)
    },
    onUpdate(dt) {
      const { position: p, velocity: v } = player
      const next = moveAsylum(previous, p.x - previous.x, p.z - previous.z)
      if (Math.abs(next.x - p.x) > 1e-6) v.x = 0
      if (Math.abs(next.z - p.z) > 1e-6) v.z = 0
      const speed = Math.hypot(v.x, v.z)
      player.stride += (speed - player.speed) * dt
      player.speed = speed
      p.set(next.x, next.y, next.z)
      previous.copy(p)
      api.camera.position.copy(p)
      api.camera.position.y += player.height
      api.camera.updateMatrixWorld()
    },
    dispose() {
      if (!building) return
      for (const lamp of building.lights) {
        const index = lights.indexOf(lamp)
        if (index >= 0) lights.splice(index, 1)
      }
      building.dispose()
      building = undefined
    },
  })
}
