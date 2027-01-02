// What a shot leaves behind: the spent case and the smoke. Metres, seconds and
// radians, Y up. No runtime three import, so node can test it.
import { HALL, generator } from './asylum.ts'
import type { Object3D } from 'three'
import type { Pistol } from './weaponModel.ts'

/** The world pass is optional. Offer it the posed gun on the camera that
 * fired, leaving standalone weapons free to use their local effects. */
export type ShotSource = Pick<Pistol, 'root' | 'port' | 'muzzle'>
const receivers = new WeakMap<object, (gun: ShotSource) => void>()

export function receiveDischarge(camera: object, receive: (gun: ShotSource) => void) {
  receivers.set(camera, receive)
  return () => { if (receivers.get(camera) === receive) receivers.delete(camera) }
}

export function handOffDischarge(camera: object, gun: ShotSource): boolean {
  const receive = receivers.get(camera)
  if (!receive) return false
  // A hidden or detached grip leaves this shot to the fallback pistol.
  for (let node: Object3D | null = gun.root; node !== camera; node = node.parent) {
    if (!node?.visible) return true
  }
  receive(gun)
  return true
}

export const BRASS = {
  radius: 0.005,
  length: 0.019,
  /** Seconds from the shot to the first knock on the floor. The foley uses
   * this too, so the ring lands with the case. */
  lands: [0.58, 0.68],
  bounce: 0.34,
  /** Slower than this off the floor and it stops hopping. */
  settle: 0.32,
} as const

export const SMOKE = {
  drag: 5.5,
  rise: 0.09,
  /** The barrel goes on smoking this long after the last shot. */
  wisp: 1.5,
  wispEvery: 0.075,
} as const

const GRAVITY = 9.81
const STEP = 1 / 120
/** Keeps a case off the skirting and a puff's soft edge out of the plaster. */
const wallAt = (inset: number) => ({ x: HALL.wall - inset, near: HALL.near - inset, far: HALL.far + inset })
const BRASS_ROOM = wallAt(0.09)
const SMOKE_ROOM = wallAt(0.22)
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))

export type Vec = [x: number, y: number, z: number]

/** Which way the pistol points: unit vectors in world space. */
export interface Aim { right: Vec; up: Vec; forward: Vec }

const mix = ({ right, up, forward }: Aim, r: number, u: number, f: number) =>
  right.map((v, i) => v * r + up[i] * u + forward[i] * f) as Vec

export interface Case {
  at: Vec
  velocity: Vec
  /** Heading and tilt of its long axis (tilt 0 lies flat), and their rates. */
  heading: number
  tilt: number
  turn: number
  tumble: number
  resting: boolean
  /** Part of a step carried over, so the path is the same at any frame rate. */
  spare: number
}

/** Up and to the right out of the port, a little behind, plus the wearer's own
 * movement. Up is always world up, whatever the pistol's cant. */
export function eject(at: Vec, aim: Aim, walk: { x: number; z: number }, random: () => number): Case {
  const flat = Math.hypot(aim.right[0], aim.right[2]) || 1
  const side = 1.35 + 0.6 * random(), back = 0.15 + 0.4 * random()
  const rx = aim.right[0] / flat, rz = aim.right[2] / flat
  return {
    at: [...at],
    velocity: [rx * side - rz * back + walk.x, 0.95 + 0.25 * random(), rz * side + rx * back + walk.z],
    heading: Math.atan2(aim.forward[0], aim.forward[2]), tilt: 0,
    turn: 14 * (random() - 0.5), tumble: 24 + 22 * random(), resting: false, spare: 0,
  }
}

function hop(c: Case, floor: number) {
  const { at, velocity: v } = c
  v[1] -= GRAVITY * STEP
  for (let i = 0; i < 3; i++) at[i] += v[i] * STEP
  c.heading += c.turn * STEP
  c.tilt += c.tumble * STEP
  const { x, near, far } = BRASS_ROOM
  if (Math.abs(at[0]) > x) {
    at[0] = clamp(at[0], -x, x)
    v[0] *= -BRASS.bounce
  }
  if (at[2] > near || at[2] < far) {
    at[2] = clamp(at[2], far, near)
    v[2] *= -BRASS.bounce
  }
  const ground = floor + BRASS.radius
  if (at[1] > ground) return
  at[1] = ground
  if (Math.abs(v[1]) * BRASS.bounce > BRASS.settle) {
    v[1] *= -BRASS.bounce
    v[0] *= 0.55
    v[2] *= 0.55
    // Each knock sends it spinning some other way.
    c.turn = 9 * Math.sin(37 * c.tilt)
    c.tumble *= 0.6
    return
  }
  // Lies on its side and rolls to a stop.
  v[1] = c.tilt = c.tumble = 0
  v[0] *= 1 - 5 * STEP
  v[2] *= 1 - 5 * STEP
  c.turn *= 1 - 5 * STEP
  if (Math.hypot(v[0], v[2]) < 0.02) c.resting = true
}

export function advanceCase(c: Case, floor: number, dt: number) {
  if (c.resting) return
  c.spare += dt
  while (c.spare >= STEP && !c.resting) {
    c.spare -= STEP
    hop(c, floor)
  }
}

export interface Puff {
  at: Vec
  velocity: Vec
  age: number
  life: number
  /** Radius at birth, and how much it has opened out by the end. */
  size: number
  growth: number
  density: number
  seed: number
}

const puff = (at: Vec, velocity: Vec, life: number, size: number, growth: number, density: number, seed: number): Puff =>
  ({ at: [...at], velocity, age: 0, life, size, growth, density, seed })

/** The blast: a jet that piles up in front of the muzzle, and a lick of gas
 * out of the open breech. */
export function blast(muzzle: Vec, port: Vec, aim: Aim, random: () => number): Puff[] {
  const out: Puff[] = []
  for (let i = 0; i < 4; i++) {
    const spread = 0.35 + 0.2 * i
    out.push(puff(muzzle, mix(aim, spread * (random() - 0.5), spread * (random() - 0.35), 1.1 + 1.35 * i + random()),
      1.5 + 1.1 * random(), 0.035 + 0.012 * i, 0.26 + 0.09 * i, 0.5 - 0.06 * i, random()))
  }
  out.push(puff(port, mix(aim, 0.75 + 0.3 * random(), 0.6, -0.1), 0.8 + 0.4 * random(), 0.02, 0.15, 0.3, random()))
  return out
}

/** A thread off the hot muzzle. `heat` runs from 1 just after a shot to 0. */
export function wisp(muzzle: Vec, heat: number, random: () => number): Puff {
  return puff(muzzle, [0.12 * (random() - 0.5), 0.5 + 0.2 * random(), 0.12 * (random() - 0.5)],
    0.7 + 0.5 * random(), 0.01, 0.07, 0.24 * heat, random())
}

/** Returns false once it has thinned away. */
export function advancePuff(p: Puff, dt: number): boolean {
  p.age += dt
  if (p.age >= p.life) return false
  // Exact for linear drag, so smoke hangs in the same place at any frame rate.
  const decay = Math.exp(-SMOKE.drag * dt)
  for (let i = 0; i < 3; i++) {
    p.at[i] += p.velocity[i] * (1 - decay) / SMOKE.drag
    p.velocity[i] *= decay
  }
  p.at[1] += SMOKE.rise * dt
  const { x, near, far } = SMOKE_ROOM
  p.at[0] = clamp(p.at[0], -x, x)
  p.at[2] = clamp(p.at[2], far, near)
  return true
}

/** Radius and opacity now. It thins as it spreads, then fades out. */
export function puffLook(p: Puff) {
  const t = p.age / p.life
  const radius = p.size + p.growth * (1 - Math.exp(-3.2 * t))
  return { radius, opacity: p.density * Math.min(1, p.age / 0.03) * (1 - t) ** 1.4 }
}

export const chance = generator
