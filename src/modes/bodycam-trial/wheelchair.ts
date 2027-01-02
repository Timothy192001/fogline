// An abandoned ward wheelchair: its shape, how it rolls and what it sounds
// like. Metres, seconds and radians, Y up. A heading of 0 faces +Z, like the
// zombies. No three import, so node can test it.
import { Builder, FOOTPRINT, type Sheet, type Vec } from './asylum.ts'
import { band, level, seeded } from './foley.ts'

export const WHEELCHAIR = {
  // Off the zombies' usual line, a few steps into the beam and side on enough
  // for the spokes to fall across the wall.
  start: { x: -0.72, z: -3.05, heading: 0.95 },
  wheel: 0.3, // radius, and half the distance between the two
  track: 0.285,
  axle: -0.1, // how far the big wheels sit behind the middle
  // Footprint around the middle.
  half: 0.33,
  back: -0.44,
  front: 0.58,
  gyration: 0.32, // how hard it is to turn against how hard it is to push
  drag: 0.55, // fraction of its speed lost to the bearings each second, about
  stick: 0.1, // m/s² on top, so that it comes to rest
  scrub: 13, // the tyres do not roll sideways
  swing: 2.6,
  most: 3.2, // m/s, however hard it is hit
  round: 0.55, // m/s from a bullet
  squeak: 0.62, // metres rolled between complaints from the dry bearing
} as const

const C = WHEELCHAIR
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))

// ---- Shape ----------------------------------------------------------------

/** A hoop around the X axis. */
function hoop(b: Builder, x: number, radius: number, pipe: number, tint: number, parts = 28) {
  const at = (i: number): Vec => {
    const t = 2 * Math.PI * i / parts
    return [x, radius * Math.cos(t), radius * Math.sin(t)]
  }
  for (let i = 0; i < parts; i++) b.tube('iron', at(i), at(i + 1), pipe, pipe, 6, tint)
}

/** Tints multiply the ward's own colours. Worn nickel is well above its dark
 * iron. Leather is a dull material, so it borrows the loose paper's. */
const NICKEL = 3.4, RUBBER = 0.35, PAINT = 1.7, LEATHER = 0.13

/** One big wheel about its own axle. +X is the outer side. */
export function wheelSheet(): Sheet {
  const b = new Builder(seeded(1))
  hoop(b, 0, C.wheel - 0.013, 0.013, RUBBER)
  hoop(b, 0, C.wheel - 0.03, 0.007, NICKEL)
  hoop(b, 0.035, C.wheel - 0.045, 0.007, NICKEL) // what the hands push
  b.tube('iron', [-0.03, 0, 0], [0.03, 0, 0], 0.022, 0.022, 10, NICKEL)
  b.tube('iron', [0.03, 0, 0], [0.036, 0, 0], 0.022, 0, 10, NICKEL)
  const spokes = 16
  for (let i = 0; i < spokes; i++) {
    // Laced to alternate ends of the hub. A little stout, or their shadows
    // fall between the texels of the flashlight's map.
    const t = 2 * Math.PI * i / spokes, lean = i % 2 ? 0.02 : -0.02, r = C.wheel - 0.032
    b.tube('iron', [lean, 0.02 * Math.cos(t), 0.02 * Math.sin(t)], [0, r * Math.cos(t), r * Math.sin(t)], 0.0032, 0.0032, 5, NICKEL)
  }
  for (const t of [0.5, 2.6, 4.7]) {
    const y = (C.wheel - 0.038) * Math.cos(t), z = (C.wheel - 0.038) * Math.sin(t)
    b.tube('iron', [0, y, z], [0.035, y, z], 0.005, 0.005, 5, NICKEL)
  }
  return b.sheets.get('iron')!
}

/** Everything that does not turn. Origin on the floor under the middle. */
export function frameSheets(): { iron: Sheet; paper: Sheet } {
  const b = new Builder(seeded(1))
  const pipe = (points: readonly Vec[], radius = 0.0115, tint = PAINT) => {
    for (let i = 1; i < points.length; i++) b.tube('iron', points[i - 1], points[i], radius, radius, 8, tint)
  }
  const seat = 0.5, wide = 0.225
  for (const s of [-1, 1]) {
    const x = s * wide
    // Back post, leaning, with the push handle bent off the top.
    pipe([[x, 0.24, -0.2], [x, seat, -0.22], [x, 0.93, -0.3], [x, 0.95, -0.33], [x, 0.95, -0.43]])
    pipe([[x, 0.95, -0.34], [x, 0.95, -0.44]], 0.017, RUBBER)
    // Arm, front post and the hanger down to the footplate.
    pipe([[x, 0.72, -0.26], [x, 0.72, 0.17], [x, 0.69, 0.2], [x, 0.2, 0.2]])
    pipe([[x, seat, -0.22], [x, seat, 0.22], [x, 0.44, 0.3], [x, 0.13, 0.43]])
    pipe([[x, 0.24, -0.2], [x, 0.24, 0.2]])
    b.box('paper', [x, 0.74, -0.03], [0.055, 0.03, 0.36], 0.01, LEATHER)
    b.box('iron', [s * 0.12, 0.12, 0.49], [0.17, 0.014, 0.15], 0.004, PAINT)
    b.tube('iron', [x, C.wheel, C.axle], [s * C.track, C.wheel, C.axle], 0.014, 0.014, 8, NICKEL)
    b.box('iron', [x, C.wheel, C.axle], [0.03, 0.14, 0.05], 0.006, PAINT)
    // Caster: stem, fork and a small solid wheel.
    pipe([[x, 0.2, 0.2], [x, 0.17, 0.2]], 0.016)
    for (const e of [-0.02, 0.02]) pipe([[x + e, 0.17, 0.2], [x + e, 0.07, 0.17]], 0.006, NICKEL)
    pipe([[x - 0.02, 0.17, 0.2], [x + 0.02, 0.17, 0.2]], 0.008, NICKEL)
    b.place([x, 0.07, 0.17], 0, () => {
      hoop(b, 0, 0.056, 0.014, RUBBER, 14)
      b.tube('iron', [-0.012, 0, 0], [0.012, 0, 0], 0.045, 0.045, 12, PAINT)
      for (const e of [-1, 1]) b.tube('iron', [e * 0.012, 0, 0], [e * 0.013, 0, 0], 0.045, 0, 12, PAINT)
    })
  }
  // The folding cross under the seat, and slack leather slung between the pipes.
  pipe([[-wide, 0.25, 0.02], [wide, seat - 0.02, 0.02]], 0.01)
  pipe([[wide, 0.25, -0.01], [-wide, seat - 0.02, -0.01]], 0.01)
  const strips = 6
  for (let i = 0; i < strips; i++) {
    const u = (i + 0.5) / strips * 2 - 1, sag = 0.045 * (1 - u * u), tilt = 0.09 * u * 1.5
    const width = 2 * wide / strips + 0.004
    b.place([u * wide, seat + 0.006 - sag, 0], 0, () => b.box('paper', [0, 0, 0], [width, 0.012, 0.41], 0, LEATHER), tilt)
    // The back stops short of the seat and leans with its posts. Turned a
    // quarter first, so that the roll tips it backwards.
    b.place([u * wide, 0.735, -0.262 - 0.7 * sag], Math.PI / 2,
      () => b.box('paper', [0, 0, 0], [0.012, 0.35, width], 0, LEATHER), -Math.atan2(0.08, 0.43))
  }
  return { iron: b.sheets.get('iron')!, paper: b.sheets.get('paper')! }
}

// ---- Rolling --------------------------------------------------------------

export interface Chair {
  x: number
  z: number
  heading: number
  /** World velocity of the middle, and yaw rate. */
  vx: number
  vz: number
  spin: number
  /** How far each wheel has turned. The left one is on +X. */
  left: number
  right: number
  /** Metres since the bearing last squeaked. */
  rolled: number
  /** Seconds since it was last knocked. Being held against a wall is one knock. */
  settled: number
}

/** Something on foot. It does not feel the chair. */
export interface Walker { x: number; z: number; vx: number; vz: number; radius: number }
export interface Noise { cue: 'squeak' | 'rattle'; /** 0 to 1 */ volume: number }

export const parkChair = (): Chair => ({ ...C.start, vx: 0, vz: 0, spin: 0, left: 0.4, right: 1.1, rolled: 0, settled: 1 })

/** Give the chair a velocity change of `kick` along (nx, nz) at a point
 * (rx, rz) from its middle. Off centre, some of it goes into turning. */
function shove(o: Chair, nx: number, nz: number, rx: number, rz: number, kick: number) {
  const lever = rz * nx - rx * nz
  o.vx += nx * kick
  o.vz += nz * kick
  o.spin += kick * lever / C.gyration ** 2
}

/** Stop a point on the chair from closing on something faster than `want`
 * along the way out of it. Returns the speed taken up. */
function meet(o: Chair, nx: number, nz: number, rx: number, rz: number, want: number): number {
  const lever = rz * nx - rx * nz
  const speed = o.vx * nx + o.vz * nz + o.spin * lever
  if (speed >= want) return 0
  shove(o, nx, nz, rx, rz, (want - speed) / (1 + (lever / C.gyration) ** 2))
  return want - speed
}

function walk(o: Chair, w: Walker): number {
  const s = Math.sin(o.heading), c = Math.cos(o.heading)
  const dx = w.x - o.x, dz = w.z - o.z
  const side = dx * c - dz * s, along = dx * s + dz * c
  const px = clamp(side, -C.half, C.half), pz = clamp(along, C.back, C.front)
  let nx = px - side, nz = pz - along, depth = w.radius - Math.hypot(nx, nz)
  if (depth <= 0) return 0
  if (nx || nz) {
    const d = Math.hypot(nx, nz)
    nx /= d
    nz /= d
  } else {
    // Already standing in it: leave by the nearest edge.
    const gaps = [side + C.half, C.half - side, along - C.back, C.front - along], least = Math.min(...gaps)
    const k = gaps.indexOf(least)
    ;[nx, nz] = [[1, 0], [-1, 0], [0, 1], [0, -1]][k]
    depth = w.radius + least
  }
  const wx = nx * c + nz * s, wz = nz * c - nx * s
  const hit = meet(o, wx, wz, px * c + pz * s, pz * c - px * s, w.vx * wx + w.vz * wz)
  o.x += wx * depth
  o.z += wz * depth
  return hit
}

function walls(o: Chair): number {
  let hit = 0
  for (const px of [-C.half, C.half]) {
    for (const pz of [C.back, C.front]) {
      const s = Math.sin(o.heading), c = Math.cos(o.heading)
      const rx = px * c + pz * s, rz = pz * c - px * s
      const x = o.x + rx, z = o.z + rz
      for (const [nx, nz, depth] of [
        [1, 0, -FOOTPRINT.x - x], [-1, 0, x - FOOTPRINT.x], [0, 1, FOOTPRINT.far - z], [0, -1, z - FOOTPRINT.near],
      ]) {
        if (depth <= 0) continue
        hit = Math.max(hit, meet(o, nx, nz, rx, rz, 0))
        o.x += nx * depth
        o.z += nz * depth
      }
    }
  }
  return hit
}

/** Move on by dt. It keeps to the lane the player walks in, which is clear of
 * everything that stands along the walls. */
export function rollChair(o: Chair, walkers: readonly Walker[], dt: number): Noise[] {
  const noises: Noise[] = []
  let knock = 0
  const steps = Math.ceil(dt * 120), h = dt / steps
  for (let i = 0; i < steps; i++) {
    for (const w of walkers) knock = Math.max(knock, walk(o, w))
    const fast = Math.hypot(o.vx, o.vz)
    if (fast > C.most) { o.vx *= C.most / fast; o.vz *= C.most / fast }
    o.spin = clamp(o.spin, -5, 5)

    const s = Math.sin(o.heading), c = Math.cos(o.heading)
    let along = o.vx * s + o.vz * c, side = o.vx * c - o.vz * s
    along *= Math.exp(-C.drag * h)
    along -= clamp(along, -C.stick * h, C.stick * h)
    side *= Math.exp(-C.scrub * h)
    o.spin *= Math.exp(-C.swing * h)
    o.spin -= clamp(o.spin, -0.2 * h, 0.2 * h)
    if (Math.abs(side) < 1e-4) side = 0
    o.vx = along * s + side * c
    o.vz = along * c - side * s

    o.x += o.vx * h
    o.z += o.vz * h
    o.heading += o.spin * h
    knock = Math.max(knock, walls(o))
    // Each wheel covers its own ground, so they turn apart as the chair does.
    o.left += (along - o.spin * C.track) * h / C.wheel
    o.right += (along + o.spin * C.track) * h / C.wheel
    o.rolled += (Math.abs(along) + 0.5 * C.track * Math.abs(o.spin)) * h
  }
  o.settled += dt
  if (knock > 0.35) {
    if (o.settled > 0.3) noises.push({ cue: 'rattle', volume: Math.min(1, knock / 2.4) })
    o.settled = 0
  }
  if (o.rolled >= C.squeak) {
    o.rolled %= C.squeak
    noises.push({ cue: 'squeak', volume: clamp(0.35 + 0.35 * Math.hypot(o.vx, o.vz), 0, 1) })
  }
  return noises
}

/** Distance along a unit ray to the seat and back, or null for a miss. */
export function aimedAtChair(o: Chair, from: Vec, way: Vec): number | null {
  const s = Math.sin(o.heading), c = Math.cos(o.heading)
  const dx = from[0] - o.x, dz = from[2] - o.z
  const start = [dx * c - dz * s, from[1], dx * s + dz * c]
  const step = [way[0] * c - way[2] * s, way[1], way[0] * s + way[2] * c]
  let enter = 0, leave = Infinity
  for (const [k, low, high] of [[0, -0.24, 0.24], [1, 0.42, 0.95], [2, -0.32, 0.22]]) {
    if (Math.abs(step[k]) < 1e-9) {
      if (start[k] < low || start[k] > high) return null
      continue
    }
    const a = (low - start[k]) / step[k], b = (high - start[k]) / step[k]
    enter = Math.max(enter, Math.min(a, b))
    leave = Math.min(leave, Math.max(a, b))
  }
  return enter <= leave ? enter : null
}

/** A round through the leather, `distance` down the ray. */
export function shootChair(o: Chair, from: Vec, way: Vec, distance: number) {
  const flat = Math.hypot(way[0], way[2])
  if (flat < 1e-6) return
  shove(o, way[0] / flat, way[2] / flat, from[0] + way[0] * distance - o.x, from[2] + way[2] * distance - o.z, C.round * flat)
}

// ---- Sound ----------------------------------------------------------------

/** A dry bearing: a thin note that slides up, catches, and lets go. */
export function chairSqueak(sr: number, seed: number): Float32Array {
  const random = seeded(seed), length = 0.2 + 0.14 * random(), d = new Float32Array(Math.ceil(sr * length))
  const base = 1050 + 420 * random(), climb = 0.22 + 0.2 * random(), chatter = 38 + 22 * random()
  const air = band(random, sr, 1200, 5200)
  let phase = 0
  for (let i = 0; i < d.length; i++) {
    const t = i / d.length
    phase += 2 * Math.PI * base * (1 + climb * Math.sin(Math.PI * t * 0.8)) / sr
    const grip = 0.6 + 0.4 * Math.sin(2 * Math.PI * chatter * i / sr)
    d[i] = Math.sin(Math.PI * t) ** 0.8 * grip * (Math.sin(phase) + 0.45 * Math.sin(2.01 * phase) + 0.2 * Math.sin(3.03 * phase) + 0.25 * air())
  }
  return level(d, 0.5)
}

/** Loose spokes, pipes and footplates jumping at once. */
export function chairRattle(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = new Float32Array(Math.ceil(sr * 0.6))
  const crack = band(random, sr, 1400, 7000)
  for (let n = 0; n < 9; n++) {
    const at = n ? 0.3 * random() ** 1.7 : 0, size = n ? 0.2 + 0.45 * random() * (1 - at) : 1
    const low = 310 + 420 * random(), high = low * (2.6 + 0.5 * random()), decay = 0.02 + 0.045 * random()
    for (let i = Math.floor(at * sr); i < d.length; i++) {
      const t = i / sr - at
      if (t > decay * 7) break
      d[i] += size * Math.exp(-t / decay) * (Math.sin(2 * Math.PI * low * t) + 0.7 * Math.sin(2 * Math.PI * high * t))
        + size * 1.6 * Math.exp(-t / 0.004) * crack()
    }
  }
  return level(d, 0.8)
}
