import { band, level, seeded } from './foley.ts'
import type { Finish } from './wallHand.ts'

// Corner frequencies and rate of the nails catching in Hz. Old plaster is
// chalky and sheds grit. Varnished timber is lower and chatters.
export const SCRATCH = {
  plaster: { low: 1300, high: 5600, catches: 58, grit: 16, volume: 0.75 },
  wood: { low: 320, high: 1500, catches: 34, grit: 3, volume: 0.85 },
} as const satisfies Record<Finish, object>

const LENGTH = 0.46

/** Four nails dragged a hand's width. Each one sticks and slips in its own
 * time. The ends fade, so one burst runs into the next. */
export function scratchSound(sr: number, seed: number, finish: Finish): Float32Array {
  const { low, high, catches, grit } = SCRATCH[finish]
  const random = seeded(seed), d = new Float32Array(Math.ceil(sr * LENGTH))
  for (let nail = 0; nail < 4; nail++) {
    const tone = 0.8 + 0.45 * random(), noise = band(random, sr, low * tone, high * tone)
    const weight = 0.5 + 0.5 * random()
    let phase = random(), rate = catches
    for (let i = 0; i < d.length; i++) {
      phase += rate / sr
      if (phase >= 1) {
        phase -= 1
        rate = catches * (0.55 + 0.9 * random())
      }
      // Slips with a snap, then drags to a halt before the next.
      d[i] += weight * noise() * (0.12 + Math.exp(-5 * phase))
    }
  }
  const chip = band(random, sr, 2200, 9000)
  for (let n = 0; n < grit; n++) {
    const at = Math.floor(random() * (d.length - 0.01 * sr)), size = 0.3 + 0.9 * random()
    for (let i = 0; i < 0.006 * sr; i++) d[at + i] += size * chip() * Math.exp(-i / (0.0012 * sr))
  }
  // Fingertips are small. Take the hiss off the top.
  const dull = 1 - Math.exp(-2 * Math.PI * high / sr)
  let y = 0
  for (let i = 0; i < d.length; i++) {
    y += dull * (d[i] - y)
    d[i] = y * Math.sin(Math.PI * i / d.length) ** 0.8
  }
  return level(d, 0.5)
}
