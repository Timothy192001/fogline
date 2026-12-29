import type { Limb, Part } from './zombieHit.ts'

// Metres, seconds and radians on the floor plane. A heading of 0 faces +Z,
// like the character models. No three import, so node can test it.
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

export type Mode = 'waiting' | 'lurk' | 'shamble' | 'freeze' | 'sprint' | 'claw' | 'stagger' | 'dead'
export type { Part }

export interface Zombie {
  mode: Mode
  x: number
  z: number
  heading: number
  /** Signed yaw of the upper body ahead of the hips during a pivot. */
  turnLead: number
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
  /** How far through a swipe, 0 to 1, how long it takes, and the arm: 1 is its right. */
  swipe: number
  swipeTime: number
  arm: 1 | -1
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
    swipe: 0, swipeTime: ZOMBIE.swipe, arm: 1, random,
  }
}

export function place(o: Zombie, x: number, z: number, heading: number, mode: 'lurk' | 'shamble') {
  Object.assign(o, { x, z, heading, mode, turnLead: 0, speed: 0, lit: 0, kx: 0, kz: 0, health: ZOMBIE.health })
  o.timer = 1.5 + 3 * o.random()
}

/** Cosine of the angle off the viewer's centre line, and the distance. */
export function sighting(o: { x: number; z: number }, v: Viewer) {
  const dx = o.x - v.x, dz = o.z - v.z, distance = Math.hypot(dx, dz)
  return { distance, facing: distance < 1e-4 ? 1 : (dx * v.fx + dz * v.fz) / distance }
}

/** Sample both ends across the width of the hall. Keep the hard cut
 * behind the player even when the preferred entrance is occupied. */
export function spawnPoint(v: Viewer, random: () => number, cast: readonly Zombie[] = []) {
  let best: { x: number; z: number } | null = null, score = -Infinity
  for (const z of [HALL.near, HALL.far]) {
    for (const lane of [-1, 0, 1]) {
      const x = (lane + (random() - 0.5) * 0.6) * HALL.x * 0.62
      const { distance, facing } = sighting({ x, z }, v)
      if (facing >= -0.2 || distance < ZOMBIE.spawnRange) continue
      if (cast.some(o => o.mode !== 'waiting' && o.mode !== 'dead' && Math.hypot(x - o.x, z - o.z) < ZOMBIE.space * 1.5)) continue
      const rank = random() + Math.min(distance, 10) * 0.15 - facing
      if (rank > score) { best = { x, z }; score = rank }
    }
  }
  return best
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
  o.mode = mode
  if (mode === 'claw') swing(o, 0)
  o.timer = mode === 'sprint' ? 1.3 + 1.6 * r : mode === 'freeze' ? 0.25 + 0.7 * r : mode === 'claw' ? 0.6 : 1.2 + 2.6 * r
}

/** Gunfire carries. Nothing in the hall sleeps through it. */
export function hearShot(o: Zombie) {
  if (o.mode === 'lurk') o.lit = Math.max(o.lit, 1.4 + 0.8 * o.random())
}

/** Returns true if this shot killed it. (dx, dz) is the bullet's way along the floor. */
export function strike(o: Zombie, part: Part, dx: number, dz: number): boolean {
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
  o.mode = 'stagger'
  o.timer = (part === 'limb' ? 0.2 : 0.32) + 0.16 * o.random()
  return false
}

/** Returns true on the step a swipe reaches the player. */
export function advance(o: Zombie, v: Viewer, others: readonly Zombie[], dt: number): boolean {
  if (dt <= 0 || o.mode === 'waiting') return false
  if (o.mode === 'dead') {
    o.timer += dt
    return false
  }
  const { distance, facing } = sighting(o, v)
  o.timer -= dt
  let landed = false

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
    case 'claw': {
      const from = o.swipe
      o.swipe += dt / o.swipeTime
      landed = from < ZOMBIE.lands && o.swipe >= ZOMBIE.lands && distance < ZOMBIE.touch
      if (o.swipe >= 1) swing(o, o.swipe - 1)
      if (o.timer <= 0 && distance > ZOMBIE.reach + 0.3) enter(o, 'shamble')
      break
    }
  }
  if (distance < ZOMBIE.reach && (o.mode === 'shamble' || o.mode === 'sprint' || o.mode === 'freeze')) enter(o, 'claw')

  o.weave += dt * (o.mode === 'sprint' ? 5.2 : 1.7)
  o.limp += dt * (3.4 + 2 * o.pace)
  const running = o.mode === 'sprint'
  let drive = 1, lead = 0
  if (o.mode !== 'lurk' && o.mode !== 'stagger') {
    // Pick the short turn before adding the weave. Otherwise a small sway
    // can reverse a half-turn when the player is directly behind us.
    const error = wrap(Math.atan2(v.x - o.x, v.z - o.z) - o.heading)
    const stray = clamp((distance - 1) / 3, 0, 1) * (running ? 0.3 : 0.55) * (Math.sin(o.weave) + 0.5 * Math.sin(2.3 * o.weave))
    const turn = error + stray * clamp(1.6 * Math.cos(error), 0, 1)
    const most = (running ? ZOMBIE.sprintTurn : ZOMBIE.walkTurn) * dt
    const step = clamp(turn, -most, most)
    o.heading = wrap(o.heading + step)
    // Keep the feet turning under the body until they can push toward
    // the player. Sample halfway through the step even on a slow frame.
    if (running || o.mode === 'shamble') drive = ease(Math.cos(error - step / 2), 0, 0.7)
    lead = clamp(error - step, -0.68, 0.68)
  }
  o.turnLead += (lead - o.turnLead) * (1 - Math.exp(-14 * dt))
  // One good leg: the walk surges and drags. The sprint is nearly even.
  const pace = running ? ZOMBIE.sprint * o.pace
    : o.mode === 'shamble' ? ZOMBIE.walk * o.pace * (1 + 0.55 * Math.sin(o.limp))
    : o.mode === 'claw' && distance > ZOMBIE.hold + 0.03 ? ZOMBIE.walk : 0 // presses in as it swipes
  const want = pace * drive
  o.speed += (want - o.speed) * (1 - Math.exp(-(want > o.speed ? 5 : 9) * dt))
  const slow = Math.exp(-7 * dt)
  o.x += (Math.sin(o.heading) * o.speed + o.kx) * dt
  o.z += (Math.cos(o.heading) * o.speed + o.kz) * dt
  o.kx *= slow
  o.kz *= slow

  function clear(x: number, z: number, radius: number) {
    const dx = o.x - x, dz = o.z - z, d = Math.hypot(dx, dz)
    if (d >= radius || d < 1e-5) return
    o.x = x + (dx / d) * radius
    o.z = z + (dz / d) * radius
  }
  for (const other of others) {
    if (other !== o && other.mode !== 'dead' && other.mode !== 'waiting') clear(other.x, other.z, ZOMBIE.space)
  }
  clear(v.x, v.z, ZOMBIE.hold)
  o.x = clamp(o.x, -HALL.x, HALL.x)
  o.z = clamp(o.z, HALL.far, HALL.near)
  return landed
}

export type Vec = readonly [number, number, number]
export interface Capsule { a: Vec; b: Vec; radius: number; part: Part; limb?: Limb }

/** First entry into the barrel or either round end of a capsule. The
 * closest point on its axis can be well past the entry on a glancing shot. */
export function rayCapsule(from: Vec, way: Vec, { a, b, radius }: Capsule): number | null {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
  const x = from[0] - a[0], y = from[1] - a[1], z = from[2] - a[2]
  const length2 = ux * ux + uy * uy + uz * uz
  const along = x * ux + y * uy + z * uz
  const slope = way[0] * ux + way[1] * uy + way[2] * uz
  const ray = x * way[0] + y * way[1] + z * way[2]
  const gap = x * x + y * y + z * z - radius * radius
  const s = length2 ? clamp(along / length2, 0, 1) : 0
  if (gap + s * (s * length2 - 2 * along) <= 0) return 0

  // Quadratic for the ray projected onto the plane normal to the bone.
  const A = length2 - slope * slope
  const B = length2 * ray - along * slope
  const C = length2 * gap - along * along
  const disc = B * B - A * C
  if (A > 1e-12 && disc >= 0) {
    const t = (-B - Math.sqrt(disc)) / A
    const at = along + t * slope
    if (t >= 0 && at >= 0 && at <= length2) return t
  }
  function cap(projection: number, offset: number) {
    const d = projection * projection - offset
    return projection < 0 && d >= 0 ? -projection - Math.sqrt(d) : Infinity
  }
  const t = Math.min(cap(ray, gap), cap(ray - slope, gap + length2 - 2 * along))
  return Number.isFinite(t) ? t : null
}

export interface Hit { distance: number; part: Part; limb?: Limb }

/** Nearest part first, so a raised arm can take a bullet meant for the head. */
export function firstHit(from: Vec, way: Vec, body: readonly Capsule[]): Hit | null {
  let best: Hit | null = null
  for (const c of body) {
    const distance = rayCapsule(from, way, c)
    if (distance !== null && (!best || distance < best.distance)) best = { distance, part: c.part, limb: c.limb }
  }
  return best
}
