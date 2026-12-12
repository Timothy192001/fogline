// Hands that live (Step 35.1): in first person the hands are never still. Every few seconds a hand tightens on its
// grip and lets go a little, the thumb shifts, the arms rise and fall with the breath, and when the player is
// winded or badly hurt the hands tremble. Pure maths here (node-tested); fparms.ts applies it.

// ---- tuning ----
export const ALIVE = {
  /** Breath: cycles per second at rest and winded, and how far the hold moves (m) up / toward the body. */
  breathHz: 0.22, breathHzWinded: 0.55,
  breathUp: 0.0035, breathBack: 0.0015, breathWinded: 2.2,
  /** Squeeze: a slow tightening (rad of extra finger curl) now and then; each finger a little apart. */
  squeeze: 0.05, squeezeEvery: [3.5, 7] as [number, number], squeezeSeconds: 1.4, fingerLag: 0.07,
  /** A constant small looseness / tightness drift per finger (rad). */
  drift: 0.018, driftHz: 0.13,
  /** Thumb shift: how far (rad) and how often it resettles. */
  thumb: 0.07, thumbEvery: [4, 9] as [number, number], thumbSeconds: 0.5,
  /** Tremble: starts below these stamina / health shares, full at 0; amplitude (m and rad) and speed. */
  trembleStamina: 0.3, trembleHealth: 0.35,
  trembleMove: 0.0022, trembleTurn: 0.012, trembleHz: 9,
  /** The stand-in stamina (until Phase F): drains while sprinting or swinging, refills at rest (share per second). */
  drainSprint: 0.09, drainSwing: 0.16, refill: 0.07,
}
// ----------------

export const FINGER_NAMES = ['index', 'middle', 'ring', 'pinky'] as const
export type FingerName = typeof FINGER_NAMES[number]

/** Smooth value noise in -1..1 (deterministic for a seed). */
export function noise1(x: number, seed: number): number {
  const h = (i: number) => {
    let n = Math.imul(i ^ Math.imul(seed, 0x9e3779b1), 0x85ebca6b)
    n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35)
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295 * 2 - 1
  }
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f)
  return h(i) + (h(i + 1) - h(i)) * u
}

/** A bump 0 -> 1 -> 0 over [0, len] seconds. */
const bump = (t: number, len: number) => (t <= 0 || t >= len ? 0 : Math.sin((t / len) * Math.PI) ** 2)

export interface LifeFrame {
  /** Hold offset (m, in view space: x right, y up, z back) from breath and tremble. */
  move: [number, number, number]
  /** Small turn (rad) of the hold about view x / y from the tremble. */
  turn: [number, number]
  /** Extra finger curl (rad) per side and finger; thumb bend. */
  curl: Record<'l' | 'r', Record<FingerName | 'thumb', number>>
  /** 0..1: how hard the hands shake now. */
  tremble: number
}

/** How strongly the hands tremble (0..1) for a stamina share and a health share (both 0..1). */
export function trembleLevel(stamina: number, health: number, o = ALIVE): number {
  const s = Math.max(0, 1 - stamina / o.trembleStamina), h = Math.max(0, 1 - health / o.trembleHealth)
  return Math.min(1, Math.max(s, h))
}

/** Stand-in stamina: 0..1, drained by sprinting and swinging. */
export class Wind {
  value = 1
  update(dt: number, sprinting: boolean, swinging: boolean, o = ALIVE): number {
    const d = (sprinting ? o.drainSprint : 0) + (swinging ? o.drainSwing : 0)
    this.value = Math.min(1, Math.max(0, this.value + (d > 0 ? -d : o.refill) * dt))
    return this.value
  }
}

export class HandLife {
  t = 0
  private breathPhase = 0
  private seed: number
  private next: Record<'l' | 'r', number>
  private since: Record<'l' | 'r', number>
  private thumbNext: Record<'l' | 'r', number>
  private thumbSince: Record<'l' | 'r', number>
  private thumbFrom: Record<'l' | 'r', number>
  private thumbTo: Record<'l' | 'r', number>
  private n = 0

  constructor(seed = 7) {
    this.seed = seed
    this.next = { l: this.wait(ALIVE.squeezeEvery), r: this.wait(ALIVE.squeezeEvery) }
    this.since = { l: 1e9, r: 1e9 }
    this.thumbNext = { l: this.wait(ALIVE.thumbEvery), r: this.wait(ALIVE.thumbEvery) }
    this.thumbSince = { l: 1e9, r: 1e9 }
    this.thumbFrom = { l: 0, r: 0 }
    this.thumbTo = { l: 0, r: 0 }
  }

  /** A deterministic wait in [a, b]. */
  private wait([a, b]: [number, number]): number { return a + (b - a) * (noise1(++this.n * 1.7 + 0.5, this.seed) * 0.5 + 0.5) }

  update(dt: number, stamina: number, health: number, o = ALIVE): LifeFrame {
    this.t += dt
    const winded = 1 - stamina
    const hz = o.breathHz + (o.breathHzWinded - o.breathHz) * winded
    this.breathPhase += dt * hz * Math.PI * 2
    const deep = 1 + (o.breathWinded - 1) * winded
    const b = Math.sin(this.breathPhase)
    const tr = trembleLevel(stamina, health, o)
    const tt = this.t * o.trembleHz
    const shake = (k: number) => noise1(tt + k * 31.7, this.seed + k) * tr
    const move: [number, number, number] = [
      shake(1) * o.trembleMove,
      b * o.breathUp * deep + shake(2) * o.trembleMove,
      -b * o.breathBack * deep + shake(3) * o.trembleMove * 0.5,
    ]
    const turn: [number, number] = [shake(4) * o.trembleTurn, shake(5) * o.trembleTurn]
    const curl = { l: {} as Record<FingerName | 'thumb', number>, r: {} as Record<FingerName | 'thumb', number> }
    for (const s of ['l', 'r'] as const) {
      this.since[s] += dt
      this.next[s] -= dt
      if (this.next[s] <= 0) { this.since[s] = 0; this.next[s] = this.wait(o.squeezeEvery) }
      this.thumbSince[s] += dt
      this.thumbNext[s] -= dt
      if (this.thumbNext[s] <= 0) {
        this.thumbFrom[s] = this.thumbValue(s, o)
        this.thumbTo[s] = noise1(++this.n * 2.3, this.seed + 9) * o.thumb
        this.thumbSince[s] = 0
        this.thumbNext[s] = this.wait(o.thumbEvery)
      }
      FINGER_NAMES.forEach((f, i) => {
        const sq = bump(this.since[s] - i * o.fingerLag, o.squeezeSeconds) * o.squeeze
        const dr = noise1(this.t * o.driftHz + i * 3.1, this.seed + (s === 'l' ? 20 : 40) + i) * o.drift
        curl[s][f] = sq + dr + shake(10 + i) * o.trembleTurn * 1.5
      })
      curl[s].thumb = this.thumbValue(s, o) + shake(15) * o.trembleTurn
    }
    return { move, turn, curl, tremble: tr }
  }

  private thumbValue(s: 'l' | 'r', o = ALIVE): number {
    const k = Math.min(1, this.thumbSince[s] / o.thumbSeconds), e = k * k * (3 - 2 * k)
    return this.thumbFrom[s] + (this.thumbTo[s] - this.thumbFrom[s]) * e
  }
}
