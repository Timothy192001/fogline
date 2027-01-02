// The camera's automatic white balance. The hall mixes tungsten lamps with a
// cold flashlight, and a body camera can only be right for one of them at a
// time. It notices late, then slides the whole picture across.
//
// Warmth is ln(red / blue) in linear light. No three import, so node can test it.
export const WHITE = {
  /** Readings are a thumbnail of the finished picture, this many cells across. */
  columns: 16,
  rows: 9,
  /** Seconds between readings. */
  every: 0.2,
  /** Seconds after a shot that the meter ignores, or the flash would pull it. */
  blind: 0.4,
  /** Warmth of the hall by flashlight with a lamp or two in view. The grade is
   * tuned for that, so it is left alone. */
  neutral: 0.12,
  /** Share of a cast the camera takes out. It never quite trusts itself. */
  strength: 0.7,
  /** Furthest correction either way: towards warm, and towards cold. */
  least: -0.12,
  most: 0.42,
  /** Off by more than `wake` it starts to correct, and stops within `rest`. */
  wake: 0.07,
  rest: 0.012,
  /** Closing rate per second, and the fastest it may slide. */
  rate: 2.6,
  speed: 0.3,
  /** Linear luminance where a cell starts to count, and counts in full. */
  dim: 0.006,
  lit: 0.03,
  /** Cells' worth of light needed before the reading is believed. */
  enough: 6,
} as const

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
const ease = (v: number, a: number, b: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const linear = (byte: number) => (byte / 255) ** 2.2

/** Warmth of an RGBA thumbnail, or null when too little of it is lit to tell.
 * Unlit corners are mostly noise, and a blown-out bulb has lost its colour. */
export function readWarmth(pixels: ArrayLike<number>): number | null {
  let red = 0, blue = 0, seen = 0
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const r = linear(pixels[i]), g = linear(pixels[i + 1]), b = linear(pixels[i + 2])
    const trust = ease(0.2126 * r + 0.7152 * g + 0.0722 * b, WHITE.dim, WHITE.lit) *
      (1 - ease(Math.max(r, g, b), 0.8, 0.98))
    red += trust * r
    blue += trust * b
    seen += trust
  }
  return seen < WHITE.enough || blue <= 0 ? null : Math.log(red / blue)
}

export interface Balance {
  /** Warmth being taken out now, and the amount last asked for. */
  now: number
  want: number
  moving: boolean
}

export const startBalance = (): Balance => ({ now: 0, want: 0, moving: false })

/** A reading it cannot use leaves the last one standing. */
export function aimBalance(o: Balance, warmth: number | null): void {
  if (warmth === null || !Number.isFinite(warmth)) return
  o.want = clamp((warmth - WHITE.neutral) * WHITE.strength, WHITE.least, WHITE.most)
}

export function advanceBalance(o: Balance, dt: number): void {
  if (dt <= 0) return
  const off = o.want - o.now
  if (Math.abs(off) > WHITE.wake) o.moving = true
  else if (Math.abs(off) < WHITE.rest) o.moving = false
  if (!o.moving) return
  const step = off * (1 - Math.exp(-WHITE.rate * dt))
  o.now += clamp(step, -WHITE.speed * dt, WHITE.speed * dt)
}

/** Multipliers for display values. Grey keeps its brightness, only the
 * balance between the channels moves. */
export function whiteGains(shift: number): [number, number, number] {
  const r = Math.exp(-shift / 2), b = Math.exp(shift / 2)
  const luma = 0.2126 * r + 0.7152 + 0.0722 * b
  return [r, 1, b].map(gain => (gain / luma) ** (1 / 2.2)) as [number, number, number]
}
