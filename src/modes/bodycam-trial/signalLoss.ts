// A blow to the vest knocks the recording about. The slices of video it lost
// are filled with the last good picture until the encoder sends a fresh one.
// Seconds, and lengths in picture heights. No three import, so node can test it.
export const SIGNAL = {
  rows: 34, // macroblock rows down the picture
  claw: { slices: 3, seconds: 0.32 },
  ground: { slices: 6, seconds: 0.55 },
  rest: 0.75, // two zombies clawing in turn must not keep the picture broken
  shift: 0.055, // how far a stale slice may sit from where it belongs
  creep: 3.5, // and how much further it slides each second, as a share of that
  colour: 0.6, // chroma left in a stale slice
} as const

/** One row of macroblocks. Damaged from `from` to `to`, as shares of the
 * width from the left, until `heals` seconds after the blow. */
export interface Row { from: number; to: number; x: number; y: number; heals: number }

const whole = (): Row => ({ from: 0, to: 0, x: 0, y: 0, heals: 0 })
export const intact = (): Row[] => Array.from({ length: SIGNAL.rows }, whole)

/** Slices are cut in reading order: each starts part way along a row, takes
 * the full width of any in between, and stops part way along its last. */
export function tear(random: () => number, { slices, seconds }: { slices: number; seconds: number }): Row[] {
  const rows = intact()
  // One slice to each share of the height, so they never pile up in one place.
  const share = SIGNAL.rows / slices
  for (let i = 0; i < slices; i++) {
    const tall = 2 + Math.floor(3 * random())
    const top = Math.floor(i * share + random() * (share - tall))
    const start = 0.85 * random(), end = 0.15 + 0.85 * random()
    const side = random() < 0.5 ? -1 : 1
    const x = side * SIGNAL.shift * (0.45 + 0.55 * random())
    const y = SIGNAL.shift * 0.4 * (2 * random() - 1)
    // The last one lasts the full time, the rest are repaired along the way.
    const heals = seconds * (i === slices - 1 ? 1 : 0.4 + 0.6 * random())
    for (let r = 0; r < tall; r++) {
      rows[top + r] = { from: r ? 0 : start, to: r === tall - 1 ? end : 1, x, y, heals }
    }
  }
  return rows
}

/** Seconds of damage left to show, and seconds since the last blow that broke
 * the picture. Decides whether another one may. */
export function makeSignal(random: () => number) {
  let age = Infinity, ends = 0
  return {
    rows: intact(),
    get age() { return age },
    get broken() { return age < ends },
    /** Returns true if the picture breaks: keep this frame to fill the gaps. */
    knock(kind: 'claw' | 'ground'): boolean {
      if (kind === 'claw' && age < SIGNAL.rest) return false
      this.rows = tear(random, SIGNAL[kind])
      age = 0
      ends = SIGNAL[kind].seconds
      return true
    },
    advance(dt: number) { age += Math.max(0, dt) },
  }
}
