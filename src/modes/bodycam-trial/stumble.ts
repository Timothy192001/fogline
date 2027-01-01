// Zombies and the bodies on the floor. Metres, seconds and radians.
// No three import, so node can test it.
export const STUMBLE = {
  toe: 0.24, // the leading foot, ahead of the hips
  thick: 0.13, // how high a trodden body carries a foot
  recover: 1.15, // seconds from the catch to running again
  crawl: 0.8, // speed left once the legs have given
} as const

/** One stretch of a body lying down, seen from above. */
export interface Lying { ax: number; az: number; bx: number; bz: number; radius: number }

function distanceToSegment(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const ux = bx - ax, uz = bz - az
  const t = Math.min(1, Math.max(0, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1)))
  return Math.hypot(x - ax - t * ux, z - az - t * uz)
}

/** 1 on the middle of a body, 0 beyond its edge. */
export function covered(x: number, z: number, bodies: readonly Lying[]): number {
  let most = 0
  for (const { ax, az, bx, bz, radius } of bodies) {
    most = Math.max(most, 1 - distanceToSegment(x, z, ax, az, bx, bz) / radius)
  }
  return most
}

/** Both toe samples are clear. Between them the toe can still cross a
 * limb's centre line or graze one of its rounded ends. */
function crossed(x: number, z: number, endX: number, endZ: number, bodies: readonly Lying[]) {
  const dx = endX - x, dz = endZ - z
  for (const { ax, az, bx, bz, radius } of bodies) {
    if (Math.min(x, endX) >= Math.max(ax, bx) + radius || Math.max(x, endX) <= Math.min(ax, bx) - radius ||
        Math.min(z, endZ) >= Math.max(az, bz) + radius || Math.max(z, endZ) <= Math.min(az, bz) - radius) continue
    // A falling body may have moved under the previous sample. Leaving
    // that contact doesn't count as a fresh trip.
    if (distanceToSegment(x, z, ax, az, bx, bz) < radius) continue
    if (distanceToSegment(ax, az, x, z, endX, endZ) < radius ||
        distanceToSegment(bx, bz, x, z, endX, endZ) < radius) return true

    // Each segment must straddle the line through the other.
    const ux = bx - ax, uz = bz - az
    const a = dx * (az - z) - dz * (ax - x)
    const b = dx * (bz - z) - dz * (bx - x)
    const start = ux * (z - az) - uz * (x - ax)
    const end = ux * (endZ - az) - uz * (endX - ax)
    if (a * b < 0 && start * end < 0) return true
  }
  return false
}

const ease = (t: number, a: number, b: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return x * x * (3 - 2 * x)
}

export interface Walker { x: number; z: number; heading: number; speed: number; random: () => number }

export interface Stumble {
  /** Seconds since the foot caught. */
  age: number
  /** 0 for a dragged toe, 1 for a headlong run. */
  force: number
  /** The leg thrown out to save it, 1 for left. */
  leg: 1 | -1
  /** The leading foot is over a body. One body trips it once. */
  over: boolean
  /** Height of what is underfoot, eased. */
  tread: number
  x: number
  z: number
  toeX: number
  toeZ: number
}

export const makeStumble = (): Stumble =>
  ({ age: Infinity, force: 0, leg: 1, over: false, tread: 0, x: 0, z: 0, toeX: NaN, toeZ: NaN })

/** Call after the walker has moved. Takes speed off it while it is falling. */
export function stumble(s: Stumble, o: Walker, bodies: readonly Lying[], dt: number) {
  if (dt <= 0) return
  // Stood up again somewhere else.
  if (Math.hypot(o.x - s.x, o.z - s.z) > 0.6) Object.assign(s, makeStumble())
  s.x = o.x
  s.z = o.z
  s.age += dt

  const x = o.x + Math.sin(o.heading) * STUMBLE.toe, z = o.z + Math.cos(o.heading) * STUMBLE.toe
  const toe = covered(x, z, bodies)
  if (!s.over && o.speed > 0.25 && s.age > STUMBLE.recover &&
      (toe > 0 || (Number.isFinite(s.toeX) && crossed(s.toeX, s.toeZ, x, z, bodies)))) {
    s.age = 0
    s.force = Math.min(1, o.speed / 3.2) * (0.8 + 0.2 * o.random())
    s.leg = o.random() < 0.5 ? 1 : -1
  }
  s.toeX = x
  s.toeZ = z
  s.over = toe > 0
  const under = STUMBLE.thick * Math.min(1, 2 * Math.max(toe, covered(o.x, o.z, bodies)))
  s.tread += (under - s.tread) * (1 - Math.exp(-14 * dt))

  // The body carries on over the caught foot before the legs run out.
  if (s.age < 0.75) {
    const most = STUMBLE.crawl + 2.4 * (1 - ease(s.age, 0.05, 0.4))
    o.speed = Math.min(o.speed, most)
  }
}

/** How far into the fall it is. `pitch` is the back, `lunge` the saving
 * step, `arms` the hands going out. The hands lead and the back rises last. */
export function stumblePose({ age, force }: Stumble) {
  const r = STUMBLE.recover
  const part = (rise: number, fall: number) => force * ease(age, 0, rise) * (1 - ease(age, fall, r))
  return { pitch: part(0.24, 0.5), lunge: part(0.3, 0.42), arms: part(0.16, 0.36) }
}
