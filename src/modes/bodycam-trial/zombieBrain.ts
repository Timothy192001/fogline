// Metres, seconds and radians on the floor plane. A heading of 0 faces +Z,
// like the character models. No three import, so node can test it.
import { CRAWL, heave } from './crawl.ts'

export const ZOMBIE = {
  health: 3,
  reach: 0.95, // stops and claws inside this distance
  charge: 4.2, // a shambler this close may break into a run
  walk: 0.72,
  sprint: 3.7,
  walkTurn: 2.1,
  sprintTurn: 4.6,
  space: 0.62,
  corpse: 7, // seconds on the floor before it can be reused
  spawnRange: 3.5,
} as const

/** Walkable part of the scaffold corridor, inset by a body's half width. */
export const HALL = { x: 1.5, near: 4.35, far: -7.1 } as const

export type Mode = 'waiting' | 'lurk' | 'shamble' | 'freeze' | 'sprint' | 'claw' | 'stagger' | 'crawl' | 'slump' | 'dead'
export type Part = 'head' | 'torso' | 'limb'
export type Leg = 'l' | 'r'

export interface Zombie {
  mode: Mode
  x: number
  z: number
  heading: number
  speed: number
  /** Seconds left in this mode, or since death. */
  timer: number
  health: number
  /** Time the body light has been on a lurker. */
  lit: number
  /** Knock-back velocity. */
  kx: number
  kz: number
  /** This one's own pace, and where it is in its limp. */
  pace: number
  limp: number
  weave: number
  /** Rounds taken in the legs, and the last one hit. */
  legs: number
  leg: Leg
  /** Seconds since the legs gave out, 0 while it is on its feet, and strides crawled. */
  down: number
  stride: number
  random: () => number
}

export interface Viewer { x: number; z: number; /** Unit vector along the floor. */ fx: number; fz: number }

function generator(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), a | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))

export function makeZombie(seed: number): Zombie {
  const random = generator(seed)
  return {
    mode: 'waiting', x: 0, z: 0, heading: 0, speed: 0, timer: 0, health: ZOMBIE.health, lit: 0,
    kx: 0, kz: 0, pace: 0.85 + 0.35 * random(), limp: 6 * random(), weave: 6 * random(),
    legs: 0, leg: 'r', down: 0, stride: 0, random,
  }
}

export function place(o: Zombie, x: number, z: number, heading: number, mode: 'lurk' | 'shamble') {
  Object.assign(o, { x, z, heading, mode, speed: 0, lit: 0, kx: 0, kz: 0, health: ZOMBIE.health, legs: 0, down: 0, stride: 0 })
  o.timer = 1.5 + 3 * o.random()
}

/** Cosine of the angle off the viewer's centre line, and the distance. */
export function sighting(o: { x: number; z: number }, v: Viewer) {
  const dx = o.x - v.x, dz = o.z - v.z, distance = Math.hypot(dx, dz)
  return { distance, facing: distance < 1e-4 ? 1 : (dx * v.fx + dz * v.fz) / distance }
}

/** An end of the hall that is behind the player and not on top of them. Null
 * while there is none: a body must never appear in the beam. */
export function spawnPoint(v: Viewer, random: () => number): { x: number; z: number } | null {
  const spots = [HALL.near, HALL.far].map(z => ({ x: (random() * 2 - 1) * HALL.x * 0.7, z }))
    .filter(spot => { const s = sighting(spot, v); return s.facing < -0.2 && s.distance >= ZOMBIE.spawnRange })
  return spots.sort((a, b) => sighting(b, v).distance - sighting(a, v).distance)[0] ?? null
}

function enter(o: Zombie, mode: Mode) {
  const r = o.random()
  if (mode === 'sprint' && o.legs) mode = 'shamble' // not on that leg
  o.mode = mode
  o.timer = mode === 'sprint' ? 1.3 + 1.6 * r : mode === 'freeze' ? 0.25 + 0.7 * r : mode === 'claw' ? 0.6 : 1.2 + 2.6 * r
}

/** Gunfire carries. Nothing in the hall sleeps through it. */
export function hearShot(o: Zombie) {
  if (o.mode === 'lurk') o.lit = Math.max(o.lit, 1.4 + 0.8 * o.random())
}

/** Returns true if this shot killed it. (dx, dz) is the bullet's way along the floor. */
export function strike(o: Zombie, part: Part, dx: number, dz: number, leg?: Leg): boolean {
  if (o.mode === 'dead' || o.mode === 'waiting') return false
  o.health -= part === 'head' ? ZOMBIE.health : part === 'torso' ? 1 : 0.5
  const push = part === 'limb' ? 0.5 : 1.15
  o.kx += dx * push
  o.kz += dz * push
  if (o.health <= 0) {
    o.mode = 'dead'
    o.speed = o.timer = 0
    return true
  }
  if (leg) {
    o.legs++
    o.leg = leg
  }
  if (o.down || o.legs >= CRAWL.legs) {
    // There is no getting up from this one.
    o.mode = 'slump'
    o.timer = o.down ? 0.22 + 0.2 * o.random() : CRAWL.fall + CRAWL.lie
    o.down ||= 1e-6
    return false
  }
  o.mode = 'stagger'
  o.timer = (leg ? 0.45 : part === 'limb' ? 0.2 : 0.32) + 0.16 * o.random()
  return false
}

export function advance(o: Zombie, v: Viewer, others: readonly Zombie[], dt: number) {
  if (dt <= 0 || o.mode === 'waiting') return
  if (o.mode === 'dead') {
    o.timer += dt
    return
  }
  const { distance, facing } = sighting(o, v)
  o.timer -= dt
  if (o.down) o.down += dt

  switch (o.mode) {
    case 'lurk':
      if (facing > 0.93) o.lit += dt
      if (o.lit > 2.2 || distance < 3) enter(o, 'freeze')
      break
    case 'freeze':
      if (o.timer <= 0) enter(o, o.random() < (distance < ZOMBIE.charge ? 0.75 : 0.3) ? 'sprint' : 'shamble')
      break
    case 'shamble':
      // Close in without warning, or stop dead and twitch.
      if (distance < ZOMBIE.charge && o.random() < 1 - Math.exp(-1.1 * dt)) enter(o, 'sprint')
      else if (o.timer <= 0) enter(o, 'freeze')
      break
    case 'sprint':
      // A run falters unless it is about to arrive.
      if (o.timer <= 0 && distance > 1.8) enter(o, o.random() < 0.5 ? 'shamble' : 'freeze')
      break
    case 'stagger':
      if (o.timer <= 0) enter(o, o.random() < 0.65 ? 'sprint' : 'shamble')
      break
    case 'claw':
      if (o.timer <= 0 && distance > ZOMBIE.reach + 0.3) enter(o, 'shamble')
      break
    case 'crawl':
      // Now and then it gives out and lies there.
      if (o.timer <= 0) {
        enter(o, 'slump')
        o.timer = 0.3 + 0.6 * o.random()
      }
      break
    case 'slump':
      if (o.timer <= 0) enter(o, 'crawl')
      break
  }
  if (distance < ZOMBIE.reach && (o.mode === 'shamble' || o.mode === 'sprint' || o.mode === 'freeze')) enter(o, 'claw')

  o.weave += dt * (o.mode === 'sprint' ? 5.2 : 1.7)
  o.limp += dt * (3.4 + 2 * o.pace)
  const running = o.mode === 'sprint'
  if (o.mode !== 'lurk' && o.mode !== 'stagger' && o.mode !== 'slump') {
    // Off the straight line at range, on it for the last stride.
    const stray = clamp((distance - 1) / 3, 0, 1) * (running ? 0.3 : 0.55) * (Math.sin(o.weave) + 0.5 * Math.sin(2.3 * o.weave))
    const turn = wrap(Math.atan2(v.x - o.x, v.z - o.z) + stray - o.heading)
    const most = (running ? ZOMBIE.sprintTurn : o.down ? CRAWL.turn : ZOMBIE.walkTurn) * dt
    o.heading = wrap(o.heading + clamp(turn, -most, most))
  }
  // One good leg: the walk surges and drags. The sprint is nearly even.
  const want = running ? ZOMBIE.sprint * o.pace
    : o.mode === 'shamble' ? ZOMBIE.walk * o.pace * (o.legs ? 0.72 : 1) * (1 + 0.55 * Math.sin(o.limp))
    : o.mode === 'crawl' && distance > CRAWL.reach ? CRAWL.speed * o.pace * heave(o.stride) : 0
  o.speed += (want - o.speed) * (1 - Math.exp(-(want > o.speed ? 5 : 9) * dt))
  const slow = Math.exp(-7 * dt)
  o.x += (Math.sin(o.heading) * o.speed + o.kx) * dt
  o.z += (Math.cos(o.heading) * o.speed + o.kz) * dt
  o.kx *= slow
  o.kz *= slow
  if (o.mode === 'crawl') o.stride += o.speed * dt / CRAWL.stride

  function clear(x: number, z: number, radius: number) {
    const dx = o.x - x, dz = o.z - z, d = Math.hypot(dx, dz)
    if (d >= radius || d < 1e-5) return
    o.x = x + (dx / d) * radius
    o.z = z + (dz / d) * radius
  }
  for (const other of others) {
    if (other !== o && other.mode !== 'dead' && other.mode !== 'waiting') clear(other.x, other.z, ZOMBIE.space)
  }
  clear(v.x, v.z, o.down ? CRAWL.reach - 0.12 : 0.6)
  // Flat out it is longer than it is wide. Keep the head and heels inside too.
  const flat = Math.min(1, o.down / CRAWL.fall)
  const fx = flat * Math.sin(o.heading), fz = flat * Math.cos(o.heading)
  const { ahead, behind } = CRAWL
  o.x = clamp(o.x, -HALL.x - Math.min(ahead * fx, -behind * fx), HALL.x - Math.max(ahead * fx, -behind * fx))
  o.z = clamp(o.z, HALL.far - Math.min(ahead * fz, -behind * fz), HALL.near - Math.max(ahead * fz, -behind * fz))
}

export type Vec = readonly [number, number, number]
export interface Capsule { a: Vec; b: Vec; radius: number; part: Part; leg?: Leg }
export interface Hit { distance: number; part: Part; leg?: Leg }

/** Distance along a unit ray to a body part, or null for a miss. Uses the
 * closest approach, a few millimetres out at the ends. */
export function rayCapsule(from: Vec, way: Vec, c: Capsule): number | null {
  const u = [c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]]
  const w = [c.a[0] - from[0], c.a[1] - from[1], c.a[2] - from[2]]
  const dot = (p: ArrayLike<number>, q: ArrayLike<number>) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2]
  const uu = dot(u, u), ud = dot(u, way), uw = dot(u, w), dw = dot(way, w)
  const det = uu - ud * ud
  const s = det > 1e-9 ? clamp((ud * dw - uw) / det, 0, 1) : 0
  const t = dw + s * ud
  if (t <= 0) return null
  const gap = Math.hypot(w[0] + s * u[0] - t * way[0], w[1] + s * u[1] - t * way[1], w[2] + s * u[2] - t * way[2])
  return gap <= c.radius ? Math.max(0, t - Math.sqrt(c.radius ** 2 - gap ** 2)) : null
}

/** Nearest part first, so a raised arm can take a bullet meant for the head. */
export function firstHit(from: Vec, way: Vec, body: readonly Capsule[]): Hit | null {
  let best: Hit | null = null
  for (const c of body) {
    const distance = rayCapsule(from, way, c)
    if (distance !== null && (!best || distance < best.distance)) best = { distance, part: c.part, leg: c.leg }
  }
  return best
}
