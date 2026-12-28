import { band, level, seeded } from './foley.ts'

/** The round travels out, then the sound travels back to the chest mic.
 * Glass and tile both chip, and loose paper lies directly over the tile. */
export function surfaceStrike(mesh: string, distance: number) {
  let sound: keyof typeof STRIKES = 'plaster'
  if (mesh === 'Asylum iron') sound = 'iron'
  if (mesh === 'Asylum wood') sound = 'wood'
  if (['Asylum floor', 'Asylum paper', 'Asylum glass'].includes(mesh)) sound = 'tile'
  return { sound, volume: STRIKES[sound].volume, delay: distance / 360 + distance / 343 }
}

// Resonant modes in Hz, decay time in seconds, and loose chips. The plaster
// crumbles, a door knocks low, and a pipe rings well past the initial snap.
// Shorter, duller sounds need more gain to carry through the pistol report.
export const STRIKES = {
  plaster: { low: 410, high: 790, decay: 0.012, chips: 14, volume: 3.2 },
  wood: { low: 185, high: 455, decay: 0.043, chips: 5, volume: 2.8 },
  tile: { low: 1520, high: 3910, decay: 0.023, chips: 9, volume: 1.85 },
  iron: { low: 940, high: 2480, decay: 0.095, chips: 0, volume: 1.4 },
} as const

/** Bake the fragments into the same spatial voice as the impact. */
export function strikeSound(sr: number, seed: number, material: keyof typeof STRIKES) {
  const { low, high, decay, chips } = STRIKES[material]
  const random = seeded(seed), d = new Float32Array(Math.ceil(sr * Math.max(0.3, decay * 5)))
  const crack = band(random, sr, 900, 7600), grit = band(random, sr, low, high * 1.5)
  const pitch = 2 * Math.PI * (0.94 + random() * 0.12)
  for (let i = 0; i < sr * decay * 5; i++) {
    const t = i / sr
    const ring = Math.sin(pitch * low * t) + 0.6 * Math.sin(pitch * high * t)
    d[i] = 2 * crack() * Math.exp(-t / 0.004) + (0.32 * ring + grit()) * Math.exp(-t / decay)
  }
  for (let n = 0; n < chips; n++) {
    const at = Math.floor(sr * (0.025 + 0.22 * random() ** 1.5))
    const size = 0.25 + 0.55 * random()
    for (let i = 0; i < sr * 0.028; i++) {
      d[at + i] += size * (grit() + 0.4 * crack()) * Math.exp(-i / (sr * 0.005))
    }
  }
  return level(d, 0.85)
}
