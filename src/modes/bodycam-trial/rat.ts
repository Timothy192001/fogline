// A rat that lives between the side room and the ward. Metres, seconds and
// radians on the floor plane, heading 0 facing +Z like the zombies. No three
// import, so node can test it.
import { HALL, DOORS } from './asylum.ts'

export const RAT = {
  first: 4, // seconds in the finished hall before the first
  rest: [20, 45], // seconds between one and the next
  scurry: 1.25,
  bolt: 3.1,
  gather: 15, // how hard it takes off and stops, m/s²
  turn: 11,
  noticed: 0.1, // seconds in the beam before it knows
  beam: 0.92, // cosine off the centre of the lens that it feels as light
  lens: 1.25, // height of the flashlight
  shy: 1.1, // it will not pass a boot closer than this if it has a choice
  near: 2, // only out in the open for somebody between these distances
  far: 9.5,
} as const

interface Spot { x: number; z: number }
/** `fx`, `fz`: unit vector along the floor. `pitch` is up from level. */
export interface Watcher extends Spot { fx: number; fz: number; pitch: number }

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

const room = DOORS[0]
/** Both ends of every run are round a corner from the whole of the hall. */
const RUNS: readonly (readonly [x: number, z: number])[][] = [
  // Down the left-hand skirting and round the ward door.
  [[-3.2, -2.95], [-2.75, -3.45], [-2.2, -3.75], [-1.88, -4.4], [-1.88, -7], [-1.6, -7.7], [-0.62, -7.7], [-0.5, -8.7], [-0.6, -9.15], [-1.7, -9.1]],
  // Straight across the light, then down the other side.
  [[-3.2, -2.95], [-2.75, -3.45], [-2.2, -3.75], [-1.2, -3.8], [0.4, -4.3], [1.3, -5.1], [1.25, -6.8], [0.1, -7.6], [-0.1, -8.7], [0.1, -9.1], [1.7, -9]],
]

export interface Path { x: Float64Array; z: Float64Array; length: number; step: number }

/** Corners cut, then stepped off at an even spacing. */
export function makePath(run: readonly (readonly [number, number])[], step = 0.03): Path {
  let points = run.map(([x, z]) => ({ x, z }))
  for (let i = 0; i < 3; i++) {
    const next = [points[0]]
    for (let k = 0; k + 1 < points.length; k++) {
      const a = points[k], b = points[k + 1]
      for (const t of [0.25, 0.75]) next.push({ x: a.x + t * (b.x - a.x), z: a.z + t * (b.z - a.z) })
    }
    next.push(points[points.length - 1])
    points = next
  }
  const x: number[] = [], z: number[] = []
  let owed = 0
  for (let k = 0; k + 1 < points.length; k++) {
    const a = points[k], b = points[k + 1], d = Math.hypot(b.x - a.x, b.z - a.z)
    for (; owed < d; owed += step) {
      x.push(a.x + (b.x - a.x) * owed / d)
      z.push(a.z + (b.z - a.z) * owed / d)
    }
    owed -= d
  }
  return { x: Float64Array.from(x), z: Float64Array.from(z), length: (x.length - 1) * step, step }
}

export const PATHS = RUNS.map(run => makePath(run))

/** Position on a path, and the way along it. */
export function onPath(path: Path, s: number) {
  const at = clamp(s / path.step, 0, path.x.length - 1.001), i = Math.floor(at), t = at - i
  const dx = path.x[i + 1] - path.x[i], dz = path.z[i + 1] - path.z[i]
  return { x: path.x[i] + t * dx, z: path.z[i] + t * dz, heading: Math.atan2(dx, dz) }
}

/** Whether somebody in the hall has a line to a spot, wherever they face.
 * It can only be through the one open side door, or the ward doors. */
export function inSight({ x, z }: Spot, from: Spot): boolean {
  if (x < -HALL.wall) {
    if (from.x < -HALL.wall) return true
    const t = (-HALL.wall - from.x) / (x - from.x)
    return Math.abs(from.z + t * (z - from.z) - room.at) < room.width / 2 + 0.15
  }
  if (z < HALL.far) {
    if (from.z < HALL.far) return true
    const t = (HALL.far - from.z) / (z - from.z)
    return Math.abs(from.x + t * (x - from.x)) < 0.95
  }
  return true
}

const TAIL = 8
/** Length of each link of the tail. */
const LINK = 0.024
/** From the middle of the body back to the root of the tail. */
const RUMP = 0.1

export type RatMode = 'away' | 'forage' | 'freeze' | 'bolt'

export interface Rat extends Spot {
  mode: RatMode
  path: Path
  /** Distance along the path, and which way along it is ahead. */
  s: number
  way: 1 | -1
  heading: number
  speed: number
  /** Seconds left in this mode, or of a dash or a pause while it forages. */
  timer: number
  dashing: boolean
  lit: number
  /** Ground covered, for the legs. */
  stride: number
  /** 0 to 1: up on its toes with its head raised. */
  alert: number
  /** Turn of the head, to whoever has the light on it. */
  look: number
  /** How sharply it is bending to one side, radians per metre. */
  bend: number
  tail: Spot[]
  random: () => number
}

export function makeRat(random: () => number): Rat {
  return {
    mode: 'away', path: PATHS[1], s: 0, way: 1, x: 0, z: 0, heading: 0, speed: 0, timer: RAT.first, dashing: false,
    lit: 0, stride: 0, alert: 0, look: 0, bend: 0, tail: Array.from({ length: TAIL }, () => ({ x: 0, z: 0 })), random,
  }
}

function between(o: Rat, [low, high]: readonly [number, number]) {
  return low + (high - low) * o.random()
}

/** How squarely a flashlight at the watcher's chest points at a spot on the
 * floor: the cosine of the angle off the middle of its beam. */
export function aimedAt({ x, z }: Spot, from: Watcher): number {
  const dx = x - from.x, dz = z - from.z
  return ((dx * from.fx + dz * from.fz) * Math.cos(from.pitch) - RAT.lens * Math.sin(from.pitch)) / Math.hypot(dx, dz, RAT.lens)
}

/** How much of a path is out in front of somebody, in their light. */
function onShow(path: Path, from: Watcher) {
  let shown = 0
  for (let s = 0; s < path.length; s += 0.1) {
    const p = onPath(path, s), dx = p.x - from.x, dz = p.z - from.z, d = Math.hypot(dx, dz)
    if (p.x < -HALL.wall || p.z < HALL.far || d < RAT.near || d > RAT.far) continue
    if ((dx * from.fx + dz * from.fz) / d > 0.9) shown += 0.1
  }
  return shown
}

function begin(o: Rat, from: Watcher): boolean {
  // Whichever way they face, it must not appear where it could be seen.
  const paths = PATHS.filter(p => onShow(p, from) > 1.5)
  if (!paths.length) return false
  const path = paths[Math.floor(o.random() * paths.length)]
  const ways = ([1, -1] as const).filter(way => !inSight(onPath(path, way > 0 ? 0 : path.length), from))
  if (!ways.length) return false
  const way = ways[Math.floor(o.random() * ways.length)], s = way > 0 ? 0 : path.length
  const at = onPath(path, s), heading = wrap(at.heading + (way > 0 ? 0 : Math.PI))
  Object.assign(o, { mode: 'forage', path, way, s, x: at.x, z: at.z, heading, speed: 0, dashing: true, lit: 0, alert: 0, look: 0, bend: 0 })
  o.timer = 0.7 + 0.5 * o.random()
  o.tail.forEach((node, i) => {
    node.x = at.x - Math.sin(heading) * (RUMP + i * LINK)
    node.z = at.z - Math.cos(heading) * (RUMP + i * LINK)
  })
  return true
}

/** Nothing between here and that end of the path but floor. */
function open(o: Rat, way: 1 | -1, from: Spot) {
  for (let s = o.s; s >= 0 && s <= o.path.length; s += way * 0.1) {
    const p = onPath(o.path, s), d = Math.hypot(p.x - from.x, p.z - from.z)
    // Somebody already on top of it is only in the way if it runs closer.
    if (d < RAT.shy && d < Math.hypot(o.x - from.x, o.z - from.z) - 0.05) return false
  }
  return true
}

/** Straight on for cover, or back the way it came if somebody is in the way. */
function flee(o: Rat, from: Spot) {
  o.mode = 'bolt'
  o.dashing = true
  const back = o.way > 0 ? -1 : 1
  if (!open(o, o.way, from) && open(o, back, from)) o.way = back
}

/** Gunfire clears the floor. */
export function startleRat(o: Rat, from: Spot) {
  if (o.mode === 'forage' || o.mode === 'freeze') flee(o, from)
}

function move(o: Rat, dt: number) {
  const ahead = wrap(onPath(o.path, o.s).heading + (o.way > 0 ? 0 : Math.PI))
  const error = wrap(ahead - o.heading), step = clamp(error, -RAT.turn * dt, RAT.turn * dt)
  o.heading = wrap(o.heading + step)
  const bend = clamp(5 * error, -4, 4)
  o.bend += (bend - o.bend) * (1 - Math.exp(-14 * dt))
  // It turns on the spot before it goes, and slows for its own corners.
  const want = o.dashing ? (o.mode === 'bolt' ? RAT.bolt : RAT.scurry) * Math.max(0, Math.cos(error)) ** 2 : 0
  o.speed += clamp(want - o.speed, -1.6 * RAT.gather * dt, RAT.gather * dt)
  o.s = clamp(o.s + o.way * o.speed * dt, 0, o.path.length)
  o.stride += o.speed * dt
  const at = onPath(o.path, o.s)
  o.x = at.x
  o.z = at.z

  // The tail is dragged, each link by the one before it.
  let px = o.x, pz = o.z, ax = -Math.sin(o.heading), az = -Math.cos(o.heading), length: number = RUMP
  for (const [i, node] of o.tail.entries()) {
    let dx = node.x - px, dz = node.z - pz
    const d = Math.hypot(dx, dz) || 1
    dx /= d
    dz /= d
    // The root is fixed to the body. No link folds back on the last.
    const stiff = i ? 0.35 : 1e3
    dx += ax * stiff
    dz += az * stiff
    const n = Math.hypot(dx, dz) || 1
    ax = dx / n
    az = dz / n
    px = node.x = px + ax * length
    pz = node.z = pz + az * length
    length = LINK
  }
}

/** Advance it. Returns 'squeal' as it gives up on hiding and runs.
 * `quiet` is whether the hall is calm enough for one to come out. */
export function stepRat(o: Rat, from: Watcher, quiet: boolean, dt: number): 'squeal' | undefined {
  if (o.mode === 'away') {
    if (o.timer > 0) o.timer -= dt
    if (o.timer <= 0 && quiet) begin(o, from)
    return
  }
  let cry: 'squeal' | undefined
  // Small steps, so a slow frame cannot carry it through a corner.
  for (let left = dt; left > 1e-9; left -= 1 / 120) {
    const h = Math.min(left, 1 / 120)
    const dx = o.x - from.x, dz = o.z - from.z, d = Math.hypot(dx, dz)
    const seen = inSight(o, from)
    const beam = seen && d < RAT.far && aimedAt(o, from) > RAT.beam
    o.lit = beam ? o.lit + h : 0
    o.timer -= h
    if (o.mode === 'forage') {
      if (d < RAT.shy && seen) flee(o, from)
      else if (o.lit > RAT.noticed) {
        o.mode = 'freeze'
        o.dashing = false
        o.timer = 0.55 + 0.6 * o.random()
      } else if (o.timer <= 0) {
        o.dashing = !o.dashing
        o.timer = o.dashing ? 0.35 + 0.6 * o.random() : 0.2 + 0.7 * o.random()
      }
    } else if (o.mode === 'freeze') {
      if (o.timer <= 0 || (d < RAT.shy && seen)) {
        flee(o, from)
        cry = 'squeal'
      }
    } else if (o.timer <= 0) {
      // Look again, in case they have stepped into the way.
      o.timer = 0.3
      if (!open(o, o.way, from)) flee(o, from)
    }
    o.alert += ((o.mode === 'freeze' ? 1 : 0) - o.alert) * (1 - Math.exp(-20 * h))
    // It stares into the light from wherever its body happens to point.
    const turn = o.mode === 'freeze' ? clamp(wrap(Math.atan2(-dx, -dz) - o.heading), -1.3, 1.3) : 0
    o.look += (turn - o.look) * (1 - Math.exp(-18 * h))
    move(o, h)
    // Gone to ground, or cornered there until they stop looking.
    if (o.s <= 0 ? o.way < 0 : o.s >= o.path.length && o.way > 0) {
      o.speed = 0
      o.dashing = false
      if (seen) continue
      o.mode = 'away'
      o.timer = between(o, RAT.rest)
      return cry
    }
  }
  return cry
}
