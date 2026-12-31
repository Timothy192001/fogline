import { band, level, seeded } from './foley.ts'

const ROUND_SPEED = 360, SOUND_SPEED = 343

/** The round travels out, then the sound travels back to the chest mic. */
export function surfaceStrike(mesh: string, distance: number) {
  let sound: keyof typeof STRIKES = 'plaster'
  if (mesh === 'Asylum iron') sound = 'iron'
  if (mesh === 'Asylum wood') sound = 'wood'
  if (mesh === 'Asylum glass') sound = 'glass'
  if (mesh === 'Asylum floor' || mesh === 'Asylum paper') sound = 'tile'
  return { sound, volume: STRIKES[sound].volume, delay: distance / ROUND_SPEED + distance / SOUND_SPEED }
}

/** Seconds from firing until loose glass hits tile and reaches the mic. */
export function glassDropDelay(shotDistance: number, height: number, floorDistance: number) {
  return shotDistance / ROUND_SPEED + Math.sqrt(2 * Math.max(0, height) / 9.8) + floorDistance / SOUND_SPEED
}

// Resonant modes in Hz, decay time in seconds, and loose chips. The plaster
// crumbles, a door knocks low, and a pipe rings well past the initial snap.
// Shorter, duller sounds need more gain to carry through the pistol report.
export const STRIKES = {
  plaster: { low: 410, high: 790, decay: 0.012, chips: 14, volume: 3.2 },
  wood: { low: 185, high: 455, decay: 0.043, chips: 5, volume: 2.8 },
  tile: { low: 1520, high: 3910, decay: 0.023, chips: 9, volume: 1.85 },
  glass: { low: 1130, high: 3420, decay: 0.05, chips: 0, volume: 1.6 },
  iron: { low: 940, high: 2480, decay: 0.095, chips: 0, volume: 1.4 },
} as const

// A sliver has two bright, inharmonic modes. Keep its pitch across bounces.
function sliver(d: Float32Array, sr: number, at: number, hz: number, gain: number) {
  const start = Math.floor(sr * at), decay = 45 / hz
  for (let i = 0; i < sr * decay * 6 && start + i < d.length; i++) {
    const t = i / sr, phase = 2 * Math.PI * hz * t
    const ring = Math.sin(phase) + 0.45 * Math.sin(1.72 * phase)
    d[start + i] += gain * ring * Math.min(1, t / 0.0004) * Math.exp(-t / decay)
  }
}

/** A few chips skitter below the pane. Use a single spatial voice for the lot. */
export function glassFragments(sr: number, seed: number) {
  const random = seeded(seed), d = new Float32Array(Math.ceil(sr * 0.36))
  for (let n = 0; n < 7; n++) {
    const hz = 2100 + random() * 2600
    const at = n === 0 ? 0 : random() ** 1.5 * 0.14
    const gain = 0.4 + 0.6 * random(), skip = 0.07 + 0.06 * random()
    sliver(d, sr, at, hz, gain)
    sliver(d, sr, at + skip, hz, gain * 0.36)
    sliver(d, sr, at + skip * 1.28, hz, gain * 0.12)
  }
  return level(d, 0.85)
}

/** Bake the initial fracture into the same spatial voice as the impact. */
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
  if (material === 'glass') {
    for (let n = 0; n < 5; n++) {
      sliver(d, sr, 0.004 + random() * 0.035, 2400 + random() * 2300, 0.35 + random() * 0.3)
    }
  }
  return level(d, 0.85)
}
