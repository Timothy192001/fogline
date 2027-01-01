// A charge that loses its line, goes shoulder first into the wall and comes
// off it still running. Metres, seconds and radians on the floor plane.
// No three import, so node can test it.
import { LAMPS } from './asylum.ts'
import { hallSolids } from './hallSolids.ts'
import { HALL, ZOMBIE, type Viewer, type Zombie } from './zombieBrain.ts'

export const CAREEN = {
  chance: 0.6, // that a charge will, once it has the room
  wait: 0.5, // after it breaks into a run, at most
  ahead: [1.2, 3], // how far down the hall it meets the wall
  slant: [0.35, 0.95], // and how sharply it runs at it
  clear: 2.1, // never closer to the player than this, where the lens would miss it
  give: 1.5, // seconds to get there before it thinks better of it
  least: 1.5, // slower than this is a brush, not a slam
  body: 0.39, // from its spine to the face its shoulder meets
  bounce: 1.7, // thrown back off it, m/s
  recover: 0.75, // seconds from the slam to a clean run
} as const

/** Half the length of wall it needs behind it, and half of what a shoulder meets. */
const BACK = 0.35, SHOULDER = 0.28
/** The praying figure stands in this bay on the right (stoneFigurePlacement.ts). */
const FIGURE = { side: 1, from: -5.47, to: -3.63 }
/** Lower than this only meets the legs, which stay clear of the wall. */
const HIP = 1
const SOLIDS = hallSolids()

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
const ease = (t: number, a: number, b: number) => {
  const x = clamp((t - a) / (b - a), 0, 1)
  return x * x * (3 - 2 * x)
}

/** How far out a shoulder meets something solid here: plaster, a shut door or
 * a timber. Null for an open doorway, a lamp or the statue. */
export function wallFace(side: 1 | -1, z: number): number | null {
  if (side === FIGURE.side && z + BACK > FIGURE.from && z - BACK < FIGURE.to) return null
  if (LAMPS.some(l => l.side === side && Math.abs(l.z - z) < SHOULDER)) return null
  let face = Infinity, backed = false
  for (const s of SOLIDS) {
    const near = side > 0 ? s.x0 : -s.x1
    if (near <= 0 || s.y0 > 0 || s.y1 < HIP) continue
    if (s.z1 > z - SHOULDER && s.z0 < z + SHOULDER) face = Math.min(face, near)
    if (s.z0 <= z - BACK && s.z1 >= z + BACK) backed = true
  }
  return backed ? face : null
}

/** How far past the walkable floor the body goes to touch it. */
const pressAt = (side: 1 | -1, z: number) => Math.max(0, (wallFace(side, z) ?? 2.05) - CAREEN.body - HALL.x)

export interface Careen {
  random: () => number
  charging: boolean
  /** Seconds until this charge may lose its line. Infinity if it never will. */
  wait: number
  /** The wall it is running at, 0 for none, where along it, and for how much longer. */
  side: 1 | -1 | 0
  z: number
  left: number
  /** Seconds since the slam, the wall it was, and how hard, 0 to 1. */
  age: number
  hit: 1 | -1
  force: number
  /** How far it is past the edge of the walkable floor, towards `hit`. */
  press: number
  /** How sure it is that it will hit, 0 to 1. The near arm comes up with it. */
  brace: number
}

export const makeCareen = (random: () => number): Careen =>
  ({ random, charging: false, wait: Infinity, side: 0, z: 0, left: 0, age: Infinity, hit: 1, force: 0, press: 0, brace: 0 })

export function resetCareen(c: Careen) {
  Object.assign(c, makeCareen(c.random))
}

/** Somewhere ahead to hit, short of the player. Null if the way is not clear. */
export function pickWall(o: { x: number; z: number }, v: { x: number; z: number }, random: () => number) {
  const way = Math.sign(v.z - o.z), spots: { side: 1 | -1; z: number }[] = []
  for (const side of [1, -1] as const) {
    for (let d: number = CAREEN.ahead[0]; d <= CAREEN.ahead[1]; d += 0.2) {
      const z = o.z + way * d
      if ((v.z - z) * way < CAREEN.clear) break
      const slant = Math.atan2(HALL.x - side * o.x, d)
      if (slant < CAREEN.slant[0] || slant > CAREEN.slant[1]) continue
      // It weaves on the way, so leave it something to miss by.
      if ([-0.25, 0, 0.25].every(miss => wallFace(side, z + miss) !== null)) spots.push({ side, z })
    }
  }
  return spots.length ? spots[Math.floor(random() * spots.length)] : null
}

/** Where the brain should think the player is. While it veers that is a point
 * past the wall, at the player's true distance, so nothing else it decides
 * changes. Otherwise it is the player. */
export function careenGoal(c: Careen, o: Zombie, v: Viewer): Viewer {
  const charging = o.mode === 'sprint'
  if (charging && !c.charging) c.wait = c.random() < CAREEN.chance ? CAREEN.wait * c.random() : Infinity
  if (charging && c.wait <= 0) {
    const spot = pickWall(o, v, c.random)
    // Once a charge. After that it means it.
    if (spot) Object.assign(c, { side: spot.side, z: spot.z, left: CAREEN.give, wait: Infinity })
  }
  c.charging = charging
  if (!charging) c.side = 0
  if (!c.side) return v
  // Keep some slant at the last, or it would run along the wall.
  const dx = c.side * Math.max(0.2, HALL.x - c.side * o.x), dz = c.z - o.z, d = Math.hypot(dx, dz)
  const distance = Math.hypot(v.x - o.x, v.z - o.z)
  if (distance < CAREEN.clear) {
    c.side = 0 // the player came to it
    return v
  }
  return { ...v, x: o.x + dx / d * distance, z: o.z + dz / d * distance }
}

/** Call after the brain has moved it. Returns true on the step it hits. */
export function careen(c: Careen, o: Zombie, dt: number): boolean {
  if (dt <= 0) return false
  c.age += dt
  c.left -= dt
  c.wait -= dt
  let slammed = false
  if (o.mode !== 'sprint' || c.left <= 0) c.side = 0
  if (c.side && c.side * o.x >= HALL.x - 0.02) {
    if (o.speed >= CAREEN.least && wallFace(c.side, o.z) !== null) {
      slammed = true
      c.age = 0
      c.hit = c.side
      c.force = clamp(o.speed / ZOMBIE.sprint, 0.55, 1)
      o.kx -= c.side * CAREEN.bounce * c.force
      o.speed *= 0.3
      o.timer = Math.max(o.timer, 1) // it has not finished with the player
    }
    c.side = 0
  }
  // The legs take a moment to gather under it again.
  if (o.mode === 'sprint' && c.age < CAREEN.recover) {
    o.speed = Math.min(o.speed, 0.5 + 4 * ease(c.age, 0.1, CAREEN.recover))
  }
  if (slammed) {
    c.press = pressAt(c.hit, o.z)
    c.brace = 0
  } else {
    if (c.side && c.press < 0.01) c.hit = c.side
    const close = c.side && c.hit === c.side ? ease(c.side * o.x, 0.75, HALL.x) : 0
    const follow = 1 - Math.exp(-(c.side ? 24 : 7) * dt)
    c.press += (close * pressAt(c.hit, o.z) - c.press) * follow
    c.brace += (close - c.brace) * follow
  }
  return slammed
}

/** How the body takes it. `lean` tips the trunk at the wall (negative is off
 * it), `head` whips after it, and `hand` is how firmly the near palm is on the
 * plaster. */
export function careenPose({ age, force, brace }: Careen) {
  if (age >= CAREEN.recover) return { lean: 0.16 * brace, head: -0.12 * brace, hand: ease(brace, 0.35, 1) }
  const crush = 1 - ease(age, 0.04, 0.2)
  const recoil = ease(age, 0.08, 0.24) * (1 - ease(age, 0.32, CAREEN.recover))
  return {
    lean: force * (0.2 * crush - 0.3 * recoil),
    head: force * (0.5 * ease(age, 0, 0.05) * (1 - ease(age, 0.09, 0.28)) + 0.22 * recoil),
    hand: 1 - ease(age, 0.16, 0.42),
  }
}
