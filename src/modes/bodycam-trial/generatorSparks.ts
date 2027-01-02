// Short-lived sparks spitting from the Ward generator's lower vent. No three
// import, so node can test the vent, the flight, the skip and the pool.
// Metres, seconds, Y up, all in the generator mesh's own coordinates. The
// ward bakes its vertices in hall space, so that origin is the hall origin.

export type Vec3 = [number, number, number]
export interface Bounds { min: Vec3; max: Vec3 }

export const SPARKS = {
  /** Two overlapping bursts at most. The oldest spark is recycled beyond this. */
  cap: 12,
  burst: { min: 3, max: 6 },
  /** Seconds from attachment to the first burst, then between bursts. */
  first: { min: 1.4, max: 3.6 },
  interval: { min: 2.8, max: 7.2 },
  /** A burst spits over this long, not on a single frame. */
  stagger: 0.045,
  /** Each spark is dark by the end of its life, and every burst within fade. */
  life: { min: 0.26, max: 0.44 },
  fade: 0.5,
  gravity: 9.81,
  /** Out of the vent, up from it and across it, in m/s. */
  speed: { min: 0.85, max: 1.7 },
  lift: { min: 0.1, max: 0.9 },
  spread: 0.42,
  /** Lean the spray toward the aisle, the side of the hall origin. */
  lean: 0.2,
  /** One skip: the bounce keeps a little height and about half the run. */
  restitution: { min: 0.24, max: 0.4 },
  keep: 0.52,
  /** Second contact: it skids to a stop on the boards. 1/s. */
  drag: 16,
  /** Horizontal travel from where it left the casing. Flight, skip and skid. */
  reach: 0.46,
  /** A brief brightening as the spark hits the floor and breaks up. */
  splash: { gain: 0.35, time: 0.05 },
  /** Exact ballistic segments, so this only bounds the flicker sampling. */
  step: 1 / 60,
  /** Clamp hitches so a tab switch cannot fast-forward many bursts at once. */
  hitch: 0.25,
  /** Proportions of the baked casing. The slatted starter guard sits just
   * inside the hoop on the end face, its lower slats about a third of the
   * way up. The spark exit spans the middle half of the guard. */
  vent: { inset: 0.063, height: 0.355, width: 0.5, tall: 0.16 },
} as const

export interface Vent {
  /** Centre of the exit, on the face of the slats. */
  origin: Vec3
  /** Horizontal unit vector out of the casing. */
  normal: Vec3
  /** Horizontal unit vector along the face, toward the aisle side. */
  side: Vec3
  halfWidth: number
  halfHeight: number
  floor: number
}

/** Axis-aligned bounds of baked xyz triples. Undefined if empty or broken. */
export function boundsOf(position: ArrayLike<number>): Bounds | undefined {
  if (position.length < 3) return undefined
  const min: Vec3 = [Infinity, Infinity, Infinity]
  const max: Vec3 = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i + 2 < position.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = position[i + k]
      if (!Number.isFinite(v)) return undefined
      if (v < min[k]) min[k] = v
      if (v > max[k]) max[k] = v
    }
  }
  return { min, max }
}

/** The lower vent on the end of the casing that faces `toward`, which
 * defaults to the hall origin where the wearer starts. The long horizontal
 * axis runs between the two slatted end guards. */
export function ventFromBounds(bounds: Bounds, toward: Vec3 = [0, 0, 0], config = SPARKS): Vent | undefined {
  const { min, max } = bounds
  const size = [0, 1, 2].map(k => max[k] - min[k])
  if (!size.every(s => Number.isFinite(s) && s > 1e-4)) return undefined
  const long = size[0] >= size[2] ? 0 : 2
  const across = 2 - long
  const centre = [0, 1, 2].map(k => (min[k] + max[k]) / 2)
  const out = toward[long] >= centre[long] ? 1 : -1
  const aisle = toward[across] >= centre[across] ? 1 : -1
  const { inset, height, width, tall } = config.vent
  const origin: Vec3 = [0, min[1] + height * size[1], 0]
  origin[long] = (out > 0 ? max[long] : min[long]) - out * inset * size[long]
  origin[across] = centre[across]
  const normal: Vec3 = [0, 0, 0], side: Vec3 = [0, 0, 0]
  normal[long] = out
  side[across] = aisle
  return {
    origin, normal, side,
    halfWidth: width * size[across] / 2,
    halfHeight: tall * size[1] / 2,
    floor: min[1],
  }
}

/** Small deterministic generator, so a seed replays the same machine. */
export function seeded(seed: number) {
  let a = seed >>> 0 || 0x9e3779b9
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface Spark {
  alive: boolean
  /** Negative while it waits for its slot in the burst. */
  age: number
  life: number
  position: Vec3
  velocity: Vec3
  restitution: number
  /** 0 in flight, 1 after the skip, 2 skidding on the boards. */
  contacts: number
  /** Age at the first floor contact, for the splash. */
  struck: number
  /** Where it touched first and where it left the casing. */
  landing: Vec3 | undefined
  start: Vec3
  phase: number
  /** Order of emission, to recycle the oldest. */
  serial: number
}

function fresh(): Spark {
  return {
    alive: false, age: 0, life: 0, position: [0, 0, 0], velocity: [0, 0, 0],
    restitution: 0, contacts: 0, struck: -1, landing: undefined, start: [0, 0, 0], phase: 0, serial: 0,
  }
}

/** Time to fall from `height` above the floor with upward speed `vy`. */
export function fallTime(height: number, vy: number, g: number = SPARKS.gravity): number {
  return (vy + Math.sqrt(Math.max(0, vy * vy + 2 * g * Math.max(0, height)))) / g
}

/** Total horizontal travel per m/s of horizontal launch speed. */
export function reachPerSpeed(height: number, vy: number, restitution: number, config = SPARKS): number {
  const g = config.gravity
  const t1 = fallTime(height, vy, g)
  const skip = 2 * restitution * Math.abs(vy - g * t1) / g
  return t1 + config.keep * skip + config.keep / config.drag
}

/** Light emitted, 0..~1.35. White-hot at the vent, cooling to dull orange. */
export function glow(spark: Spark, config = SPARKS): number {
  if (!spark.alive || spark.age < 0 || spark.age >= spark.life) return 0
  const t = spark.age / spark.life
  const cool = t < 0.06 ? 1 : Math.pow(1 - (t - 0.06) / 0.94, 1.35)
  const flicker = 0.84 + 0.16 * Math.sin(spark.age * 71 + spark.phase)
  const since = spark.struck < 0 ? Infinity : spark.age - spark.struck
  const splash = since >= 0 && since < config.splash.time ? config.splash.gain * (1 - since / config.splash.time) : 0
  return Math.max(0, cool * flicker + splash * cool)
}

export interface FieldOptions {
  seed?: number
  reducedMotion?: boolean
  config?: typeof SPARKS
}

/** The pool and its schedule. Advanced only by `update`, so a fixed seed
 * and fixed steps make it fully repeatable. */
export class SparkField {
  readonly sparks: Spark[]
  readonly vent: Vent
  readonly config: typeof SPARKS
  readonly reducedMotion: boolean
  time = 0
  next: number
  bursts = 0
  private random: () => number
  private serial = 0

  constructor(vent: Vent, { seed = 1, reducedMotion = false, config = SPARKS }: FieldOptions = {}) {
    this.vent = vent
    this.config = config
    this.reducedMotion = reducedMotion
    this.random = seeded(seed)
    this.sparks = Array.from({ length: config.cap }, fresh)
    this.next = this.between(config.first)
  }

  private between({ min, max }: { min: number; max: number }) {
    return min + (max - min) * this.random()
  }

  get live(): number {
    let n = 0
    for (const s of this.sparks) if (s.alive) n++
    return n
  }

  /** Anything to draw this frame. */
  get lit(): boolean {
    return this.sparks.some(s => s.alive && s.age >= 0)
  }

  /** Spit 3 to 6 sparks now, or `delay` seconds from now. Returns how many.
   * Reduced motion never emits. */
  burst(count?: number, delay = 0): number {
    if (this.reducedMotion) return 0
    const { burst, stagger } = this.config
    const n = Math.max(burst.min, Math.min(burst.max,
      count ?? burst.min + Math.floor(this.random() * (burst.max - burst.min + 1))))
    for (let i = 0; i < n; i++) this.emit(-delay - stagger * (i ? this.random() : 0))
    this.bursts++
    return n
  }

  private slot(): Spark {
    let oldest = this.sparks[0]
    for (const s of this.sparks) {
      if (!s.alive) return s
      if (s.serial < oldest.serial) oldest = s
    }
    return oldest
  }

  private emit(age: number) {
    const c = this.config, v = this.vent, r = this.random
    const s = this.slot()
    const u = 2 * r() - 1, w = 2 * r() - 1
    for (let k = 0; k < 3; k++) {
      s.position[k] = v.origin[k] + v.side[k] * u * v.halfWidth + v.normal[k] * 0.004
    }
    s.position[1] += w * v.halfHeight
    const out = this.between(c.speed)
    const across = out * (c.lean + c.spread * (2 * r() - 1) + 0.25 * u * c.spread)
    const lift = this.between(c.lift)
    s.restitution = this.between(c.restitution)
    // Clamp the run so that flight, skip and skid stay on the first stretch of floor.
    const per = reachPerSpeed(s.position[1] - v.floor, lift, s.restitution, c)
    const scale = Math.min(1, c.reach / (per * Math.hypot(out, across)))
    for (let k = 0; k < 3; k++) s.velocity[k] = (v.normal[k] * out + v.side[k] * across) * scale
    s.velocity[1] = lift
    s.alive = true
    s.age = age
    s.life = this.between(c.life)
    s.contacts = 0
    s.struck = -1
    s.landing = undefined
    s.start = [s.position[0], s.position[1], s.position[2]]
    s.phase = 2 * Math.PI * r()
    s.serial = ++this.serial
  }

  update(dt: number) {
    if (!(dt > 0) || !Number.isFinite(dt)) return
    dt = Math.min(dt, this.config.hitch)
    const end = this.time + dt
    // A long pause or reduced motion slides the schedule rather than queueing.
    if (this.reducedMotion) {
      while (this.next <= end) this.next += this.between(this.config.interval)
    } else {
      while (this.next <= end) {
        this.burst(undefined, this.next - this.time)
        this.next += this.between(this.config.interval)
      }
    }
    for (const s of this.sparks) if (s.alive) this.advance(s, dt)
    this.time = end
  }

  private advance(s: Spark, dt: number) {
    if (s.age < 0) {
      const wait = Math.min(-s.age, dt)
      s.age += wait
      dt -= wait
      if (dt <= 0) return
    }
    dt = Math.min(dt, s.life - s.age)
    const g = this.config.gravity, floor = this.vent.floor, p = s.position, v = s.velocity
    let left = dt
    while (left > 1e-9) {
      if (s.contacts >= 2) {
        const k = this.config.drag, f = Math.exp(-k * left), d = (1 - f) / k
        p[0] += v[0] * d
        p[2] += v[2] * d
        v[0] *= f
        v[2] *= f
        s.age += left
        break
      }
      const hit = fallTime(p[1] - floor, v[1], g)
      const h = Math.min(left, hit)
      p[0] += v[0] * h
      p[2] += v[2] * h
      p[1] += v[1] * h - 0.5 * g * h * h
      v[1] -= g * h
      s.age += h
      left -= h
      if (h < hit) break
      p[1] = floor
      if (s.contacts++ === 0) {
        s.struck = s.age
        s.landing = [p[0], p[1], p[2]]
        v[1] = -v[1] * s.restitution
        v[0] *= this.config.keep
        v[2] *= this.config.keep
      } else {
        v[1] = 0
      }
    }
    if (s.age >= s.life - 1e-9) s.alive = false
  }

  /** Let every spark go dark at once, as when the generator leaves. */
  clear() {
    for (const s of this.sparks) s.alive = false
  }
}

/** Follow the generator through late arrival, removal and replacement.
 * Halls with the same name can replace one another, so compare identities. */
export interface SceneNode { name: string; children: readonly SceneNode[] }

export const HALL_NAME = 'Asylum corridor'
export const GENERATOR_NAME = 'Ward generator'

export function findGenerator<T extends SceneNode>(children: readonly T[]): T | undefined {
  const hall = children.find(child => child.name === HALL_NAME)
  return hall?.children.find(child => child.name === GENERATOR_NAME) as T | undefined
}

export function followGenerator<T extends SceneNode>(mount: (generator: T) => (() => void) | undefined) {
  let current: T | undefined
  let release: (() => void) | undefined
  return (children: readonly T[]) => {
    const generator = findGenerator(children)
    if (generator === current) return
    release?.()
    release = undefined
    current = generator
    if (generator) release = mount(generator)
  }
}
