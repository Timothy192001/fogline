// The doors left standing open, and what moves them. Metres, seconds and
// radians, Y up. No three import, so node can test it.
import { DOORS, HALL } from './asylum.ts'
import { level, seeded } from './foley.ts'

export type Vec = readonly [number, number, number]

/** One open leaf. `angle` is how far it stands open, 0 shut. */
export interface Door {
  /** Its hinge, at the foot of the leaf. */
  x: number
  y: number
  z: number
  width: number
  height: number
  /** Yaw of the leaf when shut, and which way it turns to open. */
  shut: number
  turn: 1 | -1
  /** Where the asylum hangs it, and how far it can go either way. */
  rest: number
  least: number
  most: number
}

/** The same placings as buildAsylum(). leafRun() finds nothing if they drift
 * apart, and that door then stays still. The right-hand ward door comes first:
 * it stands across the beam from where the player starts. */
export const OPEN_DOORS: readonly Door[] = [
  { x: 0.855, y: 0.01, z: HALL.far - 0.05, width: 0.85, height: 2.73, shut: Math.PI, turn: -1, rest: 0.85, least: 0.3, most: 1.5 },
  { x: -0.855, y: 0.01, z: HALL.far - 0.05, width: 0.85, height: 2.73, shut: 0, turn: 1, rest: 1.72, least: 0.8, most: 2.1 },
  ...DOORS.filter(d => d.ajar).map((d): Door => ({
    x: d.side * (HALL.wall + 0.05), y: 0.01, z: d.at - d.width / 2, width: d.width - 0.01, height: d.height - 0.02,
    shut: -Math.PI / 2, turn: d.side, rest: d.ajar, least: 0.75, most: 1.4,
  })),
]

export const HINGE = {
  /** The frames have sagged, so each leaf leans back to where it hung. */
  sag: 0.1,
  /** Rust. Below this it does not budge, so it stops short of where it began. */
  stick: 0.045,
  drag: 0.55,
  bounce: 0.22, // of its speed, off the end of its travel
  bullet: 0.95, // rad/s from a round through the latch edge, square on
  blast: 0.3, // rad/s from the muzzle, close by
  reach: 3, // metres before that has halved
  draught: 0.32, // rad/s² at the height of a gust
  gust: 2.4, // seconds
  first: 9, // seconds before the first one
  quiet: [16, 34],
} as const

export const yaw = (d: Door, angle: number) => d.shut + d.turn * angle

/** World to leaf: along it from the hinge, up it, and out of its face. */
export function local(d: Door, angle: number, x: number, y: number, z: number): Vec {
  const c = Math.cos(yaw(d, angle)), s = Math.sin(yaw(d, angle)), dx = x - d.x, dz = z - d.z
  return [dx * c - dz * s, y - d.y, dx * s + dz * c]
}

/** Whether a point is in or on the leaf. `proud` is how far off its faces. */
export function onLeaf(d: Door, [along, up, out]: Vec, proud: number): boolean {
  return along > -0.01 && along < d.width + 0.01 && up > -0.01 && up < d.height + 0.01 && Math.abs(out) < proud
}

/** The leaf's vertices within one of the hall's merged surfaces. The asylum
 * draws a leaf in one go, so they are the longest unbroken run inside it. */
export function leafRun(position: ArrayLike<number>, d: Door): { from: number; to: number } | null {
  let best = { from: 0, to: 0 }, from = 0
  const count = position.length / 3
  for (let i = 0; i <= count; i++) {
    const inside = i < count &&
      onLeaf(d, local(d, d.rest, position[i * 3], position[i * 3 + 1], position[i * 3 + 2]), 0.12)
    if (inside) continue
    if (i - from > best.to - best.from) best = { from, to: i }
    from = i + 1
  }
  return best.to - best.from >= 24 ? best : null // at least one whole box
}

/** Triangles split into the leaf's own, renumbered from zero, and the rest.
 * Null if any joins the two, which would tear the hall. */
export function cutLeaf(index: ArrayLike<number>, { from, to }: { from: number; to: number }) {
  const leaf: number[] = [], hall: number[] = []
  for (let i = 0; i + 2 < index.length; i += 3) {
    const corners = [index[i], index[i + 1], index[i + 2]]
    const mine = corners.filter(k => k >= from && k < to).length
    if (mine === 3) leaf.push(...corners.map(k => k - from))
    else if (mine) return null
    else hall.push(...corners)
  }
  return { leaf, hall }
}

const STEP = 1 / 120

/** A heavy leaf on rusty hinges. */
export class Leaf {
  angle: number
  speed = 0
  /** How hard it last hit the end of its travel, in rad/s. Read and clear. */
  knock = 0
  private gust = 0
  private lean = 0
  private spare = 0
  readonly door: Door

  constructor(door: Door) {
    this.door = door
    this.angle = door.rest
  }

  get still() { return !this.speed && this.gust <= 0 }

  /** Unit way along the floor that a point on the leaf goes as it opens. */
  private opening(): [number, number] {
    const a = yaw(this.door, this.angle)
    return [-Math.sin(a) * this.door.turn, -Math.cos(a) * this.door.turn]
  }

  /** A round through it at (x, z), going along the unit vector `way`. */
  shot(x: number, z: number, way: Vec) {
    const { door } = this, [ox, oz] = this.opening()
    const arm = Math.min(1, Math.hypot(x - door.x, z - door.z) / door.width)
    this.speed += HINGE.bullet * arm * (way[0] * ox + way[2] * oz)
  }

  /** The air from a shot fired at (x, z). */
  blast(x: number, z: number) {
    const { door } = this, a = yaw(door, this.angle), [ox, oz] = this.opening()
    const dx = door.x + Math.cos(a) * door.width / 2 - x, dz = door.z - Math.sin(a) * door.width / 2 - z
    const distance = Math.hypot(dx, dz)
    if (distance < 1e-3) return
    this.speed += HINGE.blast / (1 + (distance / HINGE.reach) ** 2) * (dx * ox + dz * oz) / distance
  }

  /** Air moving through the building leans on it, towards its longer way. */
  draught(strength = 1) {
    const { least, most } = this.door
    this.gust = HINGE.gust
    this.lean = this.angle - least > most - this.angle ? -strength : strength
  }

  /** Fixed steps, so a slow frame swings it the same way as a fast one. */
  advance(dt: number) {
    if (this.still) {
      this.spare = 0
      return
    }
    this.spare += dt
    while (this.spare >= STEP) {
      this.spare -= STEP
      this.step()
    }
  }

  private step() {
    const { rest, least, most } = this.door
    const push = this.gust > 0 ? this.lean * HINGE.draught * Math.sin(Math.PI * this.gust / HINGE.gust) ** 2 : 0
    this.gust -= STEP
    const force = push - HINGE.sag * (this.angle - rest) - HINGE.drag * this.speed
    const next = this.speed + force * STEP, grip = HINGE.stick * STEP
    this.speed = Math.abs(next) <= grip ? 0 : next - Math.sign(next) * grip
    this.angle += this.speed * STEP
    const end = Math.min(most, Math.max(least, this.angle))
    if (end === this.angle) return
    this.angle = end
    this.knock = Math.max(this.knock, Math.abs(this.speed))
    this.speed *= -HINGE.bounce
  }
}

/** What a door is heard to do. `at` is on the leaf, `force` 0 to 1. */
export interface DoorNoise { sound: 'hinge' | 'knock'; at: Vec; force: number }

/** Listens to one leaf: the hinge complains as it starts and again each time
 * it has turned a little further, and the end of its travel knocks. */
export class DoorEar {
  private turned = Infinity
  private quiet = 0
  private last: number
  private readonly leaf: Leaf

  constructor(leaf: Leaf) {
    this.leaf = leaf
    this.last = leaf.angle
  }

  hear(dt: number): DoorNoise | null {
    const { leaf, leaf: { door, angle, speed, knock } } = this
    this.quiet -= dt
    this.turned += Math.abs(angle - this.last)
    this.last = angle
    leaf.knock = 0
    const a = yaw(door, angle)
    const point = (along: number, up: number): Vec => [door.x + Math.cos(a) * along, up, door.z - Math.sin(a) * along]
    if (knock > 0.12) return { sound: 'knock', at: point(door.width, 1.1), force: Math.min(1, knock) }
    if (leaf.still) this.turned = Infinity
    if (Math.abs(speed) < 0.05 || this.turned < 0.2 || this.quiet > 0) return null
    this.turned = 0
    this.quiet = 0.75
    return { sound: 'hinge', at: point(0, 1.4), force: Math.min(1, 0.25 + Math.abs(speed)) }
  }
}

/** Dry iron turning on iron. It sticks and lets go some tens of times a
 * second, and each slip rings the pin and the boards it is screwed to. */
export function hingeCreak(sr: number, seed: number): Float32Array {
  const random = seeded(seed), length = 0.75 + 0.35 * random()
  const d = new Float32Array(Math.ceil(sr * (length + 0.12)))
  const modes = [[430, 45, 0.9], [905, 60, 1], [1710, 95, 0.55], [2930, 160, 0.22]].map(([f, width, gain]) => {
    const pitch = f * (0.9 + 0.2 * random()), r = Math.exp(-Math.PI * width / sr)
    return { a: 2 * r * Math.cos(2 * Math.PI * pitch / sr), b: -r * r, gain: gain * (1 - r), y: 0, z: 0 }
  })
  const slow = 34 + 16 * random(), climb = 45 + 45 * random(), bend = 1.2 + random()
  let phase = 1
  for (let i = 0; i < d.length; i++) {
    const t = i / sr / length
    // It drags, catches, then runs up as the leaf gets going.
    const rate = slow + climb * Math.max(0, Math.sin(bend * Math.PI * Math.min(1, t))) ** 2
    phase += rate * (0.8 + 0.4 * random()) / sr
    let slip = 0
    if (phase >= 1) {
      phase -= 1
      slip = t < 1 ? (0.5 + 0.5 * random()) * Math.sin(Math.PI * t) ** 0.7 : 0
    }
    for (const m of modes) {
      const y = slip * m.gain + m.a * m.y + m.b * m.z
      m.z = m.y
      m.y = y
      d[i] += y
    }
  }
  return level(d, 0.8)
}
