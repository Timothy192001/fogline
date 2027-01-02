// The two sounds a rat makes. No three or Web Audio import, so node can test it.
import { band, level, seeded } from './foley.ts'

/** Seconds of running in one patter, at the speed it was made for. */
export const PATTER = 0.24

/** Claws on glazed tile: dry ticks in uneven fours, with nothing under them. */
export function clawPatter(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = new Float32Array(Math.ceil(sr * (PATTER + 0.03)))
  for (let foot = 0; foot < 12; foot++) {
    const beat = PATTER / 12
    const at = Math.floor(sr * beat * (foot + 0.7 * random())), loud = 0.35 + 0.65 * random()
    const tick = band(random, sr, 2400, 7600), dies = sr * (0.0012 + 0.0016 * random())
    for (let i = 0; i < 0.012 * sr && at + i < d.length; i++) d[at + i] += loud * tick() * Math.exp(-i / dies)
  }
  return level(d, 0.5)
}

/** A thin, cracked squeal, two or three syllables long. */
export function squeal(sr: number, seed: number): Float32Array {
  const random = seeded(seed), notes = 2 + Math.floor(2 * random())
  const d = new Float32Array(Math.ceil(sr * (notes * 0.1 + 0.02)))
  for (let n = 0; n < notes; n++) {
    const from = Math.floor(sr * (n * 0.1 + 0.02 * random())), long = sr * (0.05 + 0.035 * random())
    const top = 2900 + 900 * random(), breath = band(random, sr, 3000, 7000)
    let phase = 0
    for (let i = 0; i < long && from + i < d.length; i++) {
      const t = i / long
      phase += 2 * Math.PI * top * (0.8 + 0.35 * Math.sin(Math.PI * t) - 0.12 * t) * (1 + 0.02 * Math.sin(i / sr * 900)) / sr
      d[from + i] += Math.sin(Math.PI * t) ** 0.7 * (0.7 * Math.sin(phase) + 0.22 * Math.sin(2 * phase) + 0.5 * breath())
    }
  }
  return level(d, 0.5)
}
