import { HALL } from './asylum.ts'

// A heating main that still holds pressure, and a joint in it that does not.
// Metres and seconds, Y up. No three import, so node can test it.
export const STEAM = {
  /** On the lower of the two pipes under the ceiling (asylum.ts), between the
   * statue and the failing lamp. */
  leak: { x: 2.1, y: 2.88, z: -3.95 },
  /** Out of the joint: across the hall, down, and a little towards the wearer. */
  jet: { x: -4.1, y: -4.9, z: 0.6 },
  /** How much the jet fans out, as a fraction of its speed. */
  spread: 0.2,
  /** Seconds a burst lasts. Foley drops a sound's place in the hall after 4. */
  burst: 3.3,
  /** Seconds of quiet between bursts, and before the first. */
  quiet: [9, 17],
  first: 4,
  /** What seeps out in between, as a fraction of a full burst. */
  seep: 0.07,
  /** Puffs a second at full pressure, and the longest any lasts. */
  rate: 20,
  life: 3.2,
  /** Still air stops the jet in about this long. Then it is only warm. */
  slow: 0.42,
  rise: 0.34,
  /** The draught through the ward doors. */
  draught: 0.14,
  radius: [0.05, 0.72],
  opacity: 0.52,
  /** How close a body has to pass to drag the steam along. */
  wake: 0.55,
} as const

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
const ease = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Pressure through a burst, 0 to 1: it lets go at once, sputters and dies away. */
export function pressure(age: number): number {
  if (age < 0 || age >= STEAM.burst) return 0
  return ease(0, 0.12, age) * (1 - ease(1.5, STEAM.burst, age)) * (0.9 + 0.1 * Math.sin(age * 31) * Math.sin(age * 11.3))
}

/** The same burst as the chest microphone hears it. */
export function steamHiss(sr: number, seed: number): Float32Array {
  const data = new Float32Array(Math.floor(sr * STEAM.burst))
  // One-pole filters on white noise: the roar comes off the top of the hiss.
  const high = Math.exp(-2 * Math.PI * 1500 / sr), low = Math.exp(-2 * Math.PI * 420 / sr)
  let a = seed >>> 0, slow = 0, body = 0
  for (let i = 0; i < data.length; i++) {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0
    const white = a / 2147483648 - 1
    slow = white + (slow - white) * high
    body = white + (body - white) * low
    data[i] = pressure(i / sr) ** 1.4 * (0.34 * (white - slow) + 0.5 * body)
  }
  return data
}

export interface Puff {
  x: number; y: number; z: number
  vx: number; vy: number; vz: number
  age: number
  life: number
  /** Density it left with. 1 is a full burst. */
  strength: number
  /** Its own patch of the noise, and which way it turns. 0 to 1. */
  seed: number
}

export interface Mover { x: number; z: number; vx: number; vz: number }

/** Rolls out as it cools: fast at first, then hardly at all. */
export const puffRadius = ({ age, life }: Puff) =>
  STEAM.radius[0] + (STEAM.radius[1] - STEAM.radius[0]) * Math.sqrt(clamp(age / life, 0, 1))

/** Thins out as it spreads, and is gone before it is dropped. */
export function puffOpacity(p: Puff): number {
  const t = clamp(p.age / p.life, 0, 1)
  return STEAM.opacity * p.strength * ease(0, 0.05, t) * (1 - t) ** 1.3
}

export class Steam {
  readonly puffs: Puff[] = []
  /** Seconds into the burst, or before the next one when negative. */
  private clock: number = -STEAM.first
  private due = 0
  private readonly random: () => number
  private readonly share: number
  /** `share` cuts the number of puffs and thickens each to make up for it. */
  constructor(random: () => number, share = 1) {
    this.random = random
    this.share = share
  }

  /** Returns true on the step a burst begins. */
  update(dt: number, movers: readonly Mover[]): boolean {
    if (dt <= 0) return false
    const before = this.clock
    this.clock += dt
    if (this.clock >= STEAM.burst) {
      const [least, most] = STEAM.quiet
      this.clock = -(least + (most - least) * this.random())
    }
    for (const p of this.puffs) this.drift(p, dt, movers)
    for (let i = this.puffs.length; i--;) if (this.puffs[i].age >= this.puffs[i].life) this.puffs.splice(i, 1)

    const level = Math.max(STEAM.seep, pressure(this.clock))
    // Evenly spaced puffs, each already as old as its moment in this step. A
    // slow frame would otherwise let them go in clumps. Seeping takes fewer,
    // fainter and shorter ones.
    this.due += STEAM.rate * this.share * (0.3 + 0.7 * level) * dt
    const rate = this.due / dt
    while (this.due >= 1) {
      this.due--
      const puff = this.leave(level)
      this.drift(puff, Math.min(dt, this.due / rate), movers)
      this.puffs.push(puff)
    }
    return before < 0 && this.clock >= 0
  }

  private leave(level: number): Puff {
    const { leak, jet, spread, life } = STEAM, { random } = this
    const push = (0.2 + 0.8 * level) * (0.55 + 0.45 * random()), fan = Math.hypot(jet.x, jet.y, jet.z) * spread * push
    const off = () => fan * (random() + random() - 1)
    return {
      ...leak, age: 0, seed: random(),
      vx: jet.x * push + off(), vy: jet.y * push + off(), vz: jet.z * push + off(),
      life: life * (0.35 + 0.65 * level) * (0.75 + 0.25 * random()),
      strength: (0.3 + 0.7 * level) / Math.sqrt(this.share),
    }
  }

  private drift(p: Puff, dt: number, movers: readonly Mover[]) {
    const { slow, rise, draught, wake } = STEAM
    p.age += dt
    for (const m of movers) {
      const dx = p.x - m.x, dz = p.z - m.z, gap = Math.hypot(dx, dz), speed = Math.hypot(m.vx, m.vz)
      const near = (1 - ease(wake * 0.4, wake + 0.4 * puffRadius(p), gap)) * (1 - ease(1.7, 2.3, p.y))
      if (near <= 0 || speed < 0.1) continue
      // Carried along behind the body, and shouldered aside by it.
      const grip = 1 - Math.exp(-9 * near * dt), aside = 0.35 * speed / Math.max(gap, 0.1)
      p.vx += (m.vx * 0.7 + dx * aside - p.vx) * grip
      p.vz += (m.vz * 0.7 + dz * aside - p.vz) * grip
    }
    // Exact for constant drag, so it travels as far at any frame rate.
    const keep = Math.exp(-dt / slow), reach = slow * (1 - keep)
    const curl = 0.11 * Math.sin(p.age * 2.3 + p.seed * 40)
    for (const [at, v, calm] of [['x', 'vx', curl], ['y', 'vy', rise], ['z', 'vz', draught + 0.6 * curl]] as const) {
      p[at] += calm * dt + (p[v] - calm) * reach
      p[v] = calm + (p[v] - calm) * keep
    }
    // It pools under the ceiling and lies along the walls.
    const r = puffRadius(p)
    p.y = clamp(p.y, 0.3 * r, HALL.height - 0.3 * r)
    p.x = clamp(p.x, -HALL.wall + 0.3 * r, HALL.wall - 0.3 * r)
  }
}

export interface Glow {
  x: number; y: number; z: number
  /** Linear colour times candela. */
  r: number; g: number; b: number
  range: number
  decay: number
  /** Spotlights only: the way it points, and the cosines of its edges. */
  cone?: { x: number; y: number; z: number; outer: number; inner: number }
}

/** Adds the light reaching (x, y, z) from one lamp to `into`. Falls off the
 * way the renderer's own lights do. */
export function glowAt(into: [number, number, number], x: number, y: number, z: number, g: Glow) {
  const dx = x - g.x, dy = y - g.y, dz = z - g.z
  // A puff is a volume, so nothing is closer to a lamp than a hand's width.
  const d = Math.max(0.15, Math.hypot(dx, dy, dz))
  let level = d ** -g.decay
  if (g.range > 0) level *= clamp(1 - (d / g.range) ** 4, 0, 1) ** 2
  if (g.cone) level *= ease(g.cone.outer, Math.max(g.cone.inner, g.cone.outer + 1e-4), (dx * g.cone.x + dy * g.cone.y + dz * g.cone.z) / d)
  into[0] += g.r * level
  into[1] += g.g * level
  into[2] += g.b * level
}
