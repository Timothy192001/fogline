// Somebody heavy on the floor above. When they walk, where each boot lands,
// what it shakes out of the ceiling and how it sounds from below. Metres and
// seconds, Y up. No three import, so node can test it.
import { HALL } from './asylum.ts'
import { band, level, seeded } from './foley.ts'

export const OVERHEAD = {
  first: 12, // seconds of quiet before the first walk
  quiet: [26, 46], // and between one walk and the next
  clear: 3.2, // no walk starts with a living zombie nearer than this
  stride: 0.74,
  /** A bad leg: the short wait, then the long one. */
  gait: [0.58, 0.88],
  /** It stops, and then puts its whole weight down once more. */
  halt: 1.3,
  drop: 1.5,
  /** From in front of the player to just short of overhead. */
  from: 7.4,
  to: 1.7,
  room: 4.6, // less hall ahead than this and it comes over from behind
  side: 0.5, // how far off the centre line it may walk
  boots: 0.13, // and how far apart its feet are
  /** Push given to a hanging lamp right underneath, halved this far away. */
  jolt: 0.75,
  reach: 1.1,
} as const

type Random = () => number
export interface Footfall { x: number; z: number; force: number }
export interface Below { z: number; /** Which way they face along the hall. */ fz: number; clear: boolean }

const between = ([low, high]: readonly [number, number] | readonly number[], random: Random) => low + (high - low) * random()

/** Where a walk starts and stops along the hall. */
export function route({ z, fz }: Pick<Below, 'z' | 'fz'>): { from: number; to: number } {
  const ahead = fz > 0 ? 1 : -1
  const near = HALL.near - 0.5, far = HALL.far + 0.5
  const inside = (at: number) => Math.min(near, Math.max(far, at))
  const room = Math.abs((ahead > 0 ? near : far) - z)
  if (room >= OVERHEAD.room) return { from: inside(z + ahead * OVERHEAD.from), to: z + ahead * OVERHEAD.to }
  return { from: inside(z - ahead * OVERHEAD.from), to: inside(z + ahead * OVERHEAD.to) }
}

export class Upstairs {
  private wait: number = OVERHEAD.first
  private steps: Footfall[] = []
  private count = 0
  private readonly random: Random

  constructor(random: Random) { this.random = random }

  /** The boot that comes down in this step, if one does. */
  advance(dt: number, below: Below): Footfall | null {
    this.wait -= dt
    if (this.wait > 0) return null
    if (!this.steps.length) {
      if (!below.clear) {
        this.wait = 0
        return null
      }
      this.plan(below)
    }
    const step = this.steps.shift()!
    const { gait, halt, quiet } = OVERHEAD
    const left = this.steps.length
    // Carry the overshoot, so a slow frame does not slow the walk.
    this.wait += !left ? between(quiet, this.random)
      : left === 1 ? halt
      : gait[this.count++ % 2] * (0.94 + 0.12 * this.random())
    return step
  }

  private plan(below: Below) {
    const { from, to } = route(below)
    const { side, stride, boots, drop } = OVERHEAD
    const line = side * (2 * this.random() - 1)
    const count = Math.max(3, Math.round(Math.abs(to - from) / stride))
    for (let i = 0; i <= count; i++) {
      const foot = i % 2 ? 1 : -1
      this.steps.push({
        x: line + foot * boots, z: from + (to - from) * i / count,
        force: (foot > 0 ? 0.72 : 1) * (0.9 + 0.2 * this.random()),
      })
    }
    this.steps.push({ x: line, z: to, force: drop })
    this.count = 0
  }
}

/** How hard a boot at `step` sets a lamp hung at (x, z) moving, and which way. */
export function jolt(step: Footfall, x: number, z: number): { x: number; z: number } {
  const dx = x - step.x, dz = z - step.z, distance = Math.hypot(dx, dz)
  const push = OVERHEAD.jolt * step.force / (1 + (distance / OVERHEAD.reach) ** 2) / Math.max(distance, 0.05)
  return { x: dx * push, z: dz * push }
}

export interface Speck {
  x: number; y: number; z: number
  vx: number; vy: number; vz: number
  /** Metres a second it settles to once the air has hold of it. */
  sink: number
  age: number; life: number
  size: number; growth: number
  alpha: number; spin: number
}

export function overheadBudget(quality: string) {
  return quality === 'low' ? { specks: 110, powder: 5, grit: 5 } : { specks: 260, powder: 14, grit: 12 }
}

/** Powder that hangs, and grit that falls straight through it. */
export function shed(step: Footfall, floor: number, budget: { powder: number; grit: number }, random: Random): Speck[] {
  const out: Speck[] = []
  const add = (n: number, spread: number, make: () => Pick<Speck, 'vy' | 'sink' | 'life' | 'size' | 'growth' | 'alpha'>) => {
    for (let i = 0; i < n; i++) {
      const angle = 2 * Math.PI * random(), away = spread * Math.sqrt(random())
      const x = step.x + Math.cos(angle) * away, z = step.z + Math.sin(angle) * away
      const edge = HALL.wall - 0.2
      out.push({
        x: Math.min(edge, Math.max(-edge, x)), y: floor + HALL.height - 0.03, z,
        vx: 0.16 * (random() - 0.5), vz: 0.16 * (random() - 0.5), age: 0, spin: 2 * Math.PI * random(), ...make(),
      })
    }
  }
  add(Math.ceil(budget.powder * step.force), 0.4, () => ({
    vy: -2.5 * random(), sink: 0.55 + 0.6 * random(), life: 2.8 + 1.4 * random(),
    size: 0.1 + 0.07 * random(), growth: 0.24 + 0.2 * random(), alpha: 0.16 + 0.12 * random(),
  }))
  add(Math.ceil(budget.grit * step.force), 0.26, () => ({
    vy: -0.5 * random(), sink: 4.5 + 2 * random(), life: 1.5,
    size: 0.018 + 0.024 * random(), growth: 0, alpha: 0.95,
  }))
  return out
}

/** Returns false once it has thinned away or reached the floor. */
export function sift(p: Speck, dt: number, floor: number): boolean {
  p.age += dt
  // Gravity against drag, solved exactly, so it falls the same at any frame rate.
  const drag = 9.81 / p.sink, slow = Math.exp(-drag * dt), carry = (1 - slow) / drag
  p.x += p.vx * carry
  p.z += p.vz * carry
  p.y += -p.sink * dt + (p.vy + p.sink) * carry
  p.vx *= slow
  p.vz *= slow
  p.vy = -p.sink + (p.vy + p.sink) * slow
  return p.age < p.life && p.y > floor
}

/** Powder trails out into soft upright streaks, so a fall of it reads as a
 * curtain and not as separate puffs. */
export function speckLook(p: Speck) {
  const t = Math.min(1, p.age / p.life)
  if (!p.growth) return { size: p.size, tall: p.size, alpha: p.alpha, lean: p.spin }
  const size = p.size + p.growth * (1 - Math.exp(-2.4 * t))
  return { size, tall: size * (1.4 + 1.6 * t), lean: 0.3 * Math.sin(p.spin), alpha: p.alpha * Math.min(1, p.age / 0.12) * (1 - t * t) }
}

/** A boot through a foot of joists and plaster: no slap or grit, only the
 * boards taking the weight, then complaining. The vest microphone hears
 * nothing under 95 Hz, so the weight sits just above that. */
export function overheadStep(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = new Float32Array(Math.ceil(sr * 0.75))
  const weight = 104 + 16 * random(), joist = 186 + 44 * random(), dull = band(random, sr, 70, 340)
  const creak = 250 + 90 * random(), late = 0.13 + 0.07 * random()
  let phase = 0
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, s = t - late, rise = Math.min(1, t / 0.004)
    d[i] = rise * (Math.exp(-t / 0.075) * Math.sin(2 * Math.PI * weight * t)
      + 0.4 * Math.exp(-t / 0.045) * Math.sin(2 * Math.PI * joist * t)
      + 2.2 * Math.exp(-t / 0.05) * dull())
    if (s <= 0) continue
    // Wood slipping against a nail: a rough, sagging note.
    phase += creak * (1 - 0.35 * s) * (1 + 0.05 * Math.sin(2 * Math.PI * 23 * s)) / sr
    d[i] += 0.07 * Math.min(1, s / 0.05) * Math.exp(-s / 0.16) * (2 * (phase % 1) - 1)
  }
  return level(d, 0.9)
}
