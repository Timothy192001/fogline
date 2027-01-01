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
export type Part = 'head' | 'torso' | 'limb'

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

/** A wall can undo the push away from the wearer. Slide to the nearest
 * intersection of the hold circle and the hall, leaving room for the lens. */
function wallSlide(o: Zombie, v: Viewer, startX: number, startZ: number) {
  const wall = v.x < 0 ? -HALL.x : HALL.x
  const end = v.z < (HALL.far + HALL.near) / 2 ? HALL.far : HALL.near
  const along = ZOMBIE.hold ** 2 - (wall - v.x) ** 2
  const across = ZOMBIE.hold ** 2 - (end - v.z) ** 2
  // When both walls cut the circle, slide out of the corner. Taking the
  // shorter way into the pocket would trap the body on the next step.
  if (along >= 0) {
    const towardFar = across >= 0 ? end === HALL.near : startZ < v.z
    o.x = wall
    o.z = v.z + (towardFar ? -1 : 1) * Math.sqrt(along)
  }
  if (across >= 0) {
    const towardLeft = along >= 0 ? wall > 0 : startX < v.x
    const x = v.x + (towardLeft ? -1 : 1) * Math.sqrt(across)
    if (along < 0 || Math.hypot(x - startX, end - startZ) < Math.hypot(o.x - startX, o.z - startZ)) {
      o.x = x
      o.z = end
    }
  }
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
  const x = o.x, z = o.z
  clear(v.x, v.z, ZOMBIE.hold)
  o.x = clamp(o.x, -HALL.x, HALL.x)
  o.z = clamp(o.z, HALL.far, HALL.near)
  if (Math.min(HALL.x - Math.abs(v.x), v.z - HALL.far, HALL.near - v.z) >= ZOMBIE.hold) return landed
  if ((o.x - v.x) ** 2 + (o.z - v.z) ** 2 < ZOMBIE.hold ** 2 - 1e-10) wallSlide(o, v, x, z)

  // A corner can demand a full metre of correction. Let the stance compress
  // briefly, limiting the forced slide to twice the running speed.
  const slide = 2 * ZOMBIE.sprint * dt
  const length = Math.hypot(o.x - x, o.z - z)
  if (length > slide) {
    o.x = clamp(x + (o.x - x) * slide / length, -HALL.x, HALL.x)
    o.z = clamp(z + (o.z - z) * slide / length, HALL.far, HALL.near)
  }
  return landed
}

export type Vec = readonly [number, number, number]
export interface Capsule { a: Vec; b: Vec; radius: number; part: Part }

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
export function firstHit(from: Vec, way: Vec, body: readonly Capsule[]): { distance: number; part: Part } | null {
  let best: { distance: number; part: Part } | null = null
  for (const c of body) {
    const distance = rayCapsule(from, way, c)
    if (distance !== null && (!best || distance < best.distance)) best = { distance, part: c.part }
  }
  return best
}
