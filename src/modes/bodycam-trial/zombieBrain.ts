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
  hold: 0.72, // stands this far off the player, and leans in from there
  swipe: 0.95, // seconds from one swipe to the next, give or take
  lands: 0.46, // how far through a swipe the hand arrives
  touch: 1.15, // a swipe from further off than this misses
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
  /** Signed yaw of the upper body ahead of the hips during a pivot. */
  turnLead: number
  /** Still on its way in through a doorway: the points it has yet to pass, and the last it did. */
  route?: { x: number; z: number }[]
  speed: number
  /** Seconds left in this mode, or since death. */
  timer: number
  health: number
  /** Accumulated flashlight exposure and gunshot alert, in seconds. */
  lit: number
  /** Knock-back velocity. */
  kx: number
  kz: number
  /** This one's own pace, and where it is in its limp. */
  pace: number
  limp: number
  weave: number
  /** How far through a swipe, 0 to 1, how long it takes, and the arm: 1 is its right. */
  swipe: number
  swipeTime: number
  arm: 1 | -1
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
const ease = (t: number, a: number, b: number) => {
  const x = clamp((t - a) / (b - a), 0, 1)
  return x * x * (3 - 2 * x)
}

export function makeZombie(seed: number): Zombie {
  const random = generator(seed)
  return {
    mode: 'waiting', x: 0, z: 0, heading: 0, turnLead: 0, speed: 0, timer: 0, health: ZOMBIE.health, lit: 0,
    kx: 0, kz: 0, pace: 0.85 + 0.35 * random(), limp: 6 * random(), weave: 6 * random(),
    swipe: 0, swipeTime: ZOMBIE.swipe, arm: 1, legs: 0, leg: 'r', down: 0, stride: 0, random,
  }
}

export function place(o: Zombie, x: number, z: number, heading: number, mode: 'lurk' | 'shamble', route?: Zombie['route']) {
  Object.assign(o, {
    route, x, z, heading, mode, turnLead: 0, speed: 0, lit: 0, kx: 0, kz: 0, health: ZOMBIE.health, legs: 0, down: 0, stride: 0,
  })
  o.timer = 1.5 + 3 * o.random()
}

/** Cosine of the angle off the viewer's centre line, and the distance. */
export function sighting(o: { x: number; z: number }, v: Viewer) {
  const dx = o.x - v.x, dz = o.z - v.z, distance = Math.hypot(dx, dz)
  return { distance, facing: distance < 1e-4 ? 1 : (dx * v.fx + dz * v.fz) / distance }
}

/** Half the width of the path through a doorway. */
export const LANE = 0.12

/** Unit vector along the leg it is on, its length, and how far along and to the side it has got. */
function leg(o: Zombie, [a, b]: { x: number; z: number }[]) {
  const length = Math.hypot(b.x - a.x, b.z - a.z), x = (b.x - a.x) / length, z = (b.z - a.z) / length
  return { x, z, length, along: (o.x - a.x) * x + (o.z - a.z) * z, aside: (o.x - a.x) * z - (o.z - a.z) * x }
}

/** Keep to the path, clear of the jambs and the door leaves. */
function follow(o: Zombie, route: { x: number; z: number }[]) {
  const { x, z, length, along, aside } = leg(o, route)
  // The lane is as wide round a corner, so the turn on to the next leg is no jump.
  const t = clamp(along, -LANE, length), s = clamp(aside, -LANE, LANE)
  o.x = route[0].x + t * x + s * z
  o.z = route[0].z + t * z - s * x
  if (along >= length) route.shift()
  if (route.length < 2) o.route = undefined
}

/** An end of the hall that is behind the player and not on top of them. Null
 * while there is none: a body must never appear in the beam. */
export function spawnPoint(v: Viewer, random: () => number): { x: number; z: number } | null {
  const spots = [HALL.near, HALL.far].map(z => ({ x: (random() * 2 - 1) * HALL.x * 0.7, z }))
    .filter(spot => { const s = sighting(spot, v); return s.facing < -0.2 && s.distance >= ZOMBIE.spawnRange })
  return spots.sort((a, b) => sighting(b, v).distance - sighting(a, v).distance)[0] ?? null
}

/** The other arm next, never quite in time with the last. */
function swing(o: Zombie, from: number) {
  o.swipe = from
  o.swipeTime = ZOMBIE.swipe * (0.8 + 0.45 * o.random())
  o.arm = o.arm > 0 ? -1 : 1
}

/** Where a swiping hand is. `out` is to the arm's own side of the lens and `up`
 * is above it, in metres. It cocks beside the ear, whips across and drags off
 * low. `weight` is how far the shoulders are thrown behind it, -1 to 1. */
export function swipeArc(t: number) {
  const back = ease(t, 0, 0.3), over = ease(t, 0.32, 0.6), home = ease(t, 0.68, 1)
  return {
    out: 0.2 + 0.16 * back - 0.44 * over + 0.28 * home,
    up: -0.1 + 0.32 * back - 0.44 * over + 0.12 * home,
    weight: -0.6 * back + 1.6 * over - home,
  }
}

function enter(o: Zombie, mode: Mode) {
  const r = o.random()
  if (mode === 'sprint' && o.legs) mode = 'shamble' // not on that leg
  o.mode = mode
  if (mode === 'claw') swing(o, 0)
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

/** Returns true on the step a swipe reaches the player. */
export function advance(o: Zombie, v: Viewer, others: readonly Zombie[], dt: number): boolean {
  if (dt <= 0 || o.mode === 'waiting') return false
  if (o.mode === 'dead') {
    o.timer += dt
    return false
  }
  const { distance } = sighting(o, v)
  o.timer -= dt
  let landed = false
  if (o.down) o.down += dt

  switch (o.mode) {
    case 'lurk':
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
    case 'claw': {
      const from = o.swipe
      o.swipe += dt / o.swipeTime
      landed = from < ZOMBIE.lands && o.swipe >= ZOMBIE.lands && distance < ZOMBIE.touch
      if (o.swipe >= 1) swing(o, o.swipe - 1)
      if (o.timer <= 0 && distance > ZOMBIE.reach + 0.3) enter(o, 'shamble')
      break
    }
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
  let drive = 1, lead = 0
  if (o.mode !== 'lurk' && o.mode !== 'stagger' && o.mode !== 'slump') {
    // Head for the player, or along the doorway path while still coming in.
    let dx = v.x - o.x, dz = v.z - o.z
    if (o.route) {
      const { x, z, aside } = leg(o, o.route)
      dx = x - aside * z
      dz = z + aside * x
    }
    // Pick the short turn before adding the weave. Otherwise a small sway
    // can reverse a half-turn when the player is directly behind us. Off the
    // straight line at range, on it for the last stride and on a doorway path.
    const error = wrap(Math.atan2(dx, dz) - o.heading)
    const stray = o.route ? 0 : clamp((distance - 1) / 3, 0, 1) * (running ? 0.3 : 0.55) * (Math.sin(o.weave) + 0.5 * Math.sin(2.3 * o.weave))
    const turn = error + stray * clamp(1.6 * Math.cos(error), 0, 1)
    const most = (running ? ZOMBIE.sprintTurn : o.down ? CRAWL.turn : ZOMBIE.walkTurn) * dt
    const step = clamp(turn, -most, most)
    o.heading = wrap(o.heading + step)
    // Keep the feet turning under the body until they can push toward
    // the player. Sample halfway through the step even on a slow frame.
    if (running || o.mode === 'shamble') drive = ease(Math.cos(error - step / 2), 0, 0.7)
    // Flat on the tiles the whole body turns at once, chest and hips together.
    lead = o.down ? 0 : clamp(error - step, -0.68, 0.68)
  }
  o.turnLead += (lead - o.turnLead) * (1 - Math.exp(-14 * dt))
  // One good leg: the walk surges and drags. The sprint is nearly even.
  // A round through one leg slows the limp. With both gone it hauls itself along.
  const pace = running ? ZOMBIE.sprint * o.pace
    : o.mode === 'shamble' ? ZOMBIE.walk * o.pace * (o.legs ? 0.72 : 1) * (1 + 0.55 * Math.sin(o.limp))
    : o.mode === 'claw' && distance > ZOMBIE.hold + 0.03 ? ZOMBIE.walk // presses in as it swipes
    : o.mode === 'crawl' && distance > CRAWL.reach ? CRAWL.speed * o.pace * heave(o.stride) : 0
  const want = pace * drive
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
  clear(v.x, v.z, o.down ? CRAWL.reach - 0.12 : ZOMBIE.hold)
  // On a doorway path it keeps to the lane, clear of the jambs. Once it is
  // through (follow() drops the route), the hall's own bounds take over.
  if (o.route) follow(o, o.route)
  if (!o.route) {
    // Flat out it is longer than it is wide. Keep the head and heels inside too.
    const flat = Math.min(1, o.down / CRAWL.fall)
    const fx = flat * Math.sin(o.heading), fz = flat * Math.cos(o.heading)
    const { ahead, behind } = CRAWL
    o.x = clamp(o.x, -HALL.x - Math.min(ahead * fx, -behind * fx), HALL.x - Math.max(ahead * fx, -behind * fx))
    o.z = clamp(o.z, HALL.far - Math.min(ahead * fz, -behind * fz), HALL.near - Math.max(ahead * fz, -behind * fz))
  }
  return landed
}

export type Vec = readonly [number, number, number]
/** Which arm a limb capsule belongs to, and whether it is the forearm. */
export interface Arm { side: 'l' | 'r'; forearm: boolean }
/** `leg` marks a thigh or shin, `arm` an upper arm or forearm. */
export interface Capsule { a: Vec; b: Vec; radius: number; part: Part; leg?: Leg; arm?: Arm }
export interface Hit { distance: number; part: Part; leg?: Leg; arm?: Arm }

/** Angular kick in radians. The moment arm is in metres. The elbow can only
 * move along its current hinge, from straight to roughly 140 degrees bent. */
export function armKick(flinch: number, shoulderLever: number, elbowLever: number, bend: number) {
  const age = 1 - flinch
  // The elbow snaps first. Hold the shoulder a little longer as it follows.
  const shoulder = Math.min(0.5, 1.8 * shoulderLever) * flinch ** 2 * Math.min(1, age * 8)
  const elbow = clamp(elbowLever * 3.5, -Math.min(bend, 0.55), clamp(2.45 - bend, 0, 0.55))
    * flinch ** 3 * Math.min(1, age * 14)
  return { shoulder, elbow }
}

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
    if (distance !== null && (!best || distance < best.distance)) best = { distance, part: c.part, leg: c.leg, arm: c.arm }
  }
  return best
}
