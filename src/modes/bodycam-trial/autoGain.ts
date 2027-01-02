// The camera's automatic gain. Pointed into the dark it slowly turns itself up,
// and the noise comes up with the picture. Swing back to the lit end of the hall
// and everything is too bright for a moment, until it catches up.
//
// Light is linear luminance. Gain is kept as a logarithm, so up and down feel
// alike. No three import, so node can test it.
export const GAIN = {
  /** Readings are a thumbnail of the finished picture, this many cells across. */
  columns: 16,
  rows: 9,
  /** Seconds between readings. */
  every: 0.2,
  /** Seconds after a shot that the meter ignores. A flash is over long before. */
  blind: 0.3,
  /** How strongly the reading favours the middle of the picture. */
  centre: 1.5,
  /** Reading of the opening view down the hall, which the grade is tuned for.
   * Anything this bright or brighter is left alone. */
  neutral: 0.024,
  /** Share of the missing light it makes up, and the most it multiplies by.
   * The dark has to stay dark. */
  strength: 0.55,
  most: 1.75,
  /** Off by more than `wake` it starts to move, and stops within `rest`. */
  wake: 0.09,
  rest: 0.01,
  /** Closing rates per second. It opens up slowly and stops down quickly. */
  open: 1.1,
  close: 4.5,
} as const

const linear = (byte: number) => (byte / 255) ** 2.2

/** Undo the highlight shoulder at the end of modules/postfx.ts. */
export function sceneLight(shown: number, highlightGain: number): number {
  const q = -Math.log(1 - Math.min(0.995, Math.max(0, shown)))
  return highlightGain > 0 ? (Math.sqrt(1 + 4 * highlightGain * q) - 1) / (2 * highlightGain) : q
}

/** Light in an RGBA thumbnail of the finished picture, as it would have been
 * with no gain. `exposed` is the gain that was on it, `pedestal` the sensor's
 * own black level. Working back like this keeps the meter from chasing itself. */
export function readLight(pixels: ArrayLike<number>, exposed: number, highlightGain: number, pedestal: number): number {
  let light = 0, total = 0
  for (let y = 0; y < GAIN.rows; y++) {
    for (let x = 0; x < GAIN.columns; x++) {
      const i = 4 * (y * GAIN.columns + x)
      const across = (2 * x + 1) / GAIN.columns - 1, down = (2 * y + 1) / GAIN.rows - 1
      const weight = Math.exp(-GAIN.centre * (across * across + down * down))
      const shown = 0.2126 * linear(pixels[i]) + 0.7152 * linear(pixels[i + 1]) + 0.0722 * linear(pixels[i + 2])
      light += weight * sceneLight(shown - pedestal, highlightGain)
      total += weight
    }
  }
  return light / total / exposed
}

export interface AutoGain {
  /** Logarithm of the gain in use, and of the one last asked for. */
  now: number
  want: number
  moving: boolean
}

export const startGain = (): AutoGain => ({ now: 0, want: 0, moving: false })

/** A reading it cannot use leaves the last one standing. */
export function aimGain(o: AutoGain, light: number): void {
  if (!Number.isFinite(light)) return
  const missing = Math.log(GAIN.neutral / Math.max(light, 1e-5))
  o.want = Math.min(Math.log(GAIN.most), Math.max(0, GAIN.strength * missing))
}

export function advanceGain(o: AutoGain, dt: number): void {
  if (dt <= 0) return
  const off = o.want - o.now
  if (Math.abs(off) > GAIN.wake) o.moving = true
  else if (Math.abs(off) < GAIN.rest) o.moving = false
  if (o.moving) o.now += off * (1 - Math.exp(-(off > 0 ? GAIN.open : GAIN.close) * dt))
}

/** The part of the picture settings that gain changes. */
export interface Sensor { exposure: number; grain?: number }

/** Turn the sensor up for one draw. Call the result to put it back, so live
 * tuning and other passes only ever see the settings themselves. */
export function turnUp(sensor: Sensor, gain: number): () => void {
  const { exposure, grain } = sensor
  sensor.exposure = exposure * gain
  if (grain !== undefined) sensor.grain = grain * gain
  return () => {
    sensor.exposure = exposure
    if (grain !== undefined) sensor.grain = grain
  }
}
