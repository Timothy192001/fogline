import { HALL, generator } from './asylum.ts'
import { band, level as normalise } from './foley.ts'

// A storm a long way off, seen through the glazed doors that close the wing.
// Metres, seconds, radians and candela. No three import, so node can test it.
export const STORM = {
  /** First strike after the hall appears, while the first zombie still has its
   * back turned in the far doorway. Then a long, uneven wait. */
  first: 3.4,
  gap: [24, 52],
  /** Return strokes in one strike. With the lull either side of it, this stays
   * under three flashes a second, even on top of the odd muzzle flash. */
  strokes: 2,
  spread: [0.26, 0.42],
  /** Each stroke decays to 1/e in this long. Cloud holds the light a little. */
  tail: 0.1,
  /** How far off it lands. Far enough that the sound always comes late. */
  distance: [800, 2600],
  sound: 343,
  /** What the whole window throws down the wing at full strength. */
  candela: 360,
  decay: 1.2,
  range: 36,
  /** Full across the open doorway, and nothing by the corners of the hall
   * beside it, where light would show through the join between the walls. */
  angle: 0.19,
  penumbra: 0.14,
  /** Reduced motion: one slow swell of sheet lightning in place of the strokes. */
  swell: 1.8,
  swellPeak: 0.35,
} as const

/** The panes of the two shut leaves, from `leaf` in asylum.ts. Inside their
 * glass but behind its glazing bars, which stay black across the glow. */
export const WINDOW = {
  x: 0.43, // either side of the middle
  y: 2.05,
  z: HALL.end - 0.036,
  width: 0.63,
  height: 1.11,
} as const

/** Where the light starts and what it points at: clear of the doors that would
 * shade it, and through the middle of the open pair into the hall. */
export const SOURCE = { x: 0, y: WINDOW.y, z: HALL.end + 0.16 } as const
export const AIM = { x: 0, y: 1.25, z: HALL.far } as const

export interface Strike {
  /** Seconds after the first stroke, and how strong each is, 0 to 1. */
  strokes: { at: number; peak: number }[]
  distance: number
}

const between = ([a, b]: readonly [number, number] | readonly number[], k: number) => a + (b - a) * k

export function makeStrike(random: () => number): Strike {
  const strokes: Strike['strokes'] = []
  const distance = between(STORM.distance, random())
  // Nearer is brighter. Either stroke may be the strong one.
  const near = 1 - 0.35 * (distance - STORM.distance[0]) / (STORM.distance[1] - STORM.distance[0])
  const strong = random() < 0.5 ? 0 : 1
  for (let i = 0, at = 0; i < STORM.strokes; i++, at += between(STORM.spread, random())) {
    strokes.push({ at, peak: near * (i === strong ? 1 : 0.45 + 0.25 * random()) })
  }
  return { strokes, distance }
}

/** Brightest moment between two ages of a strike, 0 to 1. A stroke is shorter
 * than a slow frame, so ask about the frame and never miss one. */
export function glow({ strokes }: Strike, from: number, to: number, reducedMotion: boolean): number {
  if (reducedMotion) {
    const t = to / STORM.swell
    return t <= 0 || t >= 1 ? 0 : STORM.swellPeak * strokes[0].peak * Math.sin(Math.PI * t) ** 2
  }
  let level = 0
  for (const { at, peak } of strokes) {
    if (to < at) continue
    level = Math.max(level, peak * Math.exp(-Math.max(0, from - at) / STORM.tail))
  }
  return level < 0.004 ? 0 : level
}

/** How loud the thunder is when it gets here, 0 to 1, and how low it plays.
 * Distance takes the crack off it before it takes the rumble. */
export function thunderclap(distance: number): { volume: number; rate: number } {
  const far = (distance - STORM.distance[0]) / (STORM.distance[1] - STORM.distance[0])
  return { volume: 1 - 0.55 * far, rate: 1.05 - 0.3 * far }
}

/** Keeps the time. `advance` returns this frame's glow, and the thunder on the
 * one frame that it arrives. */
export class Storm {
  private wait: number = STORM.first
  private strike: Strike | undefined
  private age = 0
  private readonly rolling: { in: number; distance: number }[] = []
  private readonly random: () => number
  private readonly reducedMotion: boolean

  constructor(random: () => number, reducedMotion = false) {
    this.random = random
    this.reducedMotion = reducedMotion
  }

  advance(dt: number): { level: number; thunder?: ReturnType<typeof thunderclap> } {
    if (dt <= 0) return { level: this.strike ? glow(this.strike, this.age, this.age, this.reducedMotion) : 0 }
    let from = this.age
    this.age += dt
    this.wait -= dt
    if (this.wait <= 0) {
      this.strike = makeStrike(this.random)
      from = this.age = 0
      this.wait = between(STORM.gap, this.random())
      this.rolling.push({ in: this.strike.distance / STORM.sound + dt, distance: this.strike.distance })
    }
    const level = this.strike ? glow(this.strike, from, this.age, this.reducedMotion) : 0
    for (const r of this.rolling) r.in -= dt
    const arrived = this.rolling[0]?.in <= 0 ? this.rolling.shift() : undefined
    return { level, thunder: arrived && thunderclap(arrived.distance) }
  }
}

/** A strike heard from indoors, through walls and along the wing. The sound
 * from each bend of the channel arrives on its own, so it cracks, rolls and
 * swells again before it dies. The chest microphone loses the deepest part. */
export function thunder(sr: number, seed: number): Float32Array {
  const random = generator(seed), d = new Float32Array(Math.ceil(sr * 5.5))
  const rumble = band(random, sr, 70, 260), tear = band(random, sr, 180, 900)
  const claps = Array.from({ length: 11 }, (_, i) => {
    const at = i ? 3.4 * random() ** 1.5 : 0
    return { at, size: (i ? 0.25 + 0.6 * random() : 1) * Math.exp(-at / 1.9), rise: 0.025 + 0.06 * at, fall: 0.16 + 0.3 * random() + 0.2 * at }
  })
  for (let i = 0; i < d.length; i++) {
    const t = i / sr
    let body = 0, edge = 0
    for (const { at, size, rise, fall } of claps) {
      if (t < at) continue
      const swell = size * (1 - Math.exp(-(t - at) / rise)) * Math.exp(-(t - at) / fall)
      body += swell
      edge += swell * Math.exp(-at / 0.5) // only the nearest bends still tear
    }
    d[i] = (rumble() * (0.06 * Math.exp(-t / 1.6) + body) + 0.35 * tear() * edge) * Math.min(1, (5.5 - t) / 0.8)
  }
  return normalise(d, 0.9)
}
