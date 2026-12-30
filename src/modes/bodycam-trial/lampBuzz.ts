// The wall lamps on old wiring: a mains buzz from every shade, and the loose
// one arcing each time it sags. Metres, seconds and Hz. No three or Web Audio
// import, so node can test it.
import { LAMPS } from './asylum.ts'
import { band, level, seeded } from './foley.ts'

export const BUZZ = {
  mains: 50, // as the building's own hum in audioSynth.ts
  loop: 2,
  // Kept low: any louder and the vest mic turns the whole hall down to fit it.
  steady: 0.03,
  loose: 0.05, // the faulty one, at full brightness
  strain: 0.13, // extra from the faulty one, by how far it has sagged
  arc: 0.4,
  // Share of full brightness. The gap keeps a shimmer on the line from arcing.
  sags: 0.8,
  holds: 0.87,
  dead: 0.02,
} as const

/** Filament and fitting shaken twice a cycle. Every partial fits the loop a
 * whole number of times, so it has no seam. */
export function mainsBuzz(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = new Float32Array(Math.round(sr * BUZZ.loop))
  const partials = Array.from({ length: 24 }, (_, i) => {
    const k = i + 1, pitch = 2 * BUZZ.mains * k
    // Tin shade: a hollow low end, and a rattle where the vest mic is keenest.
    const body = 1 / k + 0.5 * Math.exp(-(((pitch - 1500) / 500) ** 2))
    return { pitch, size: body * (0.6 + 0.8 * random()), phase: 2 * Math.PI * random(), beat: 1 + Math.floor(4 * random()), lag: 2 * Math.PI * random() }
  })
  for (const { pitch, size, phase, beat, lag } of partials) {
    if (pitch > sr * 0.45) continue
    const turn = 2 * Math.PI * pitch / sr, slow = 2 * Math.PI * beat / d.length
    for (let i = 0; i < d.length; i++) d[i] += size * (0.75 + 0.25 * Math.sin(slow * i + lag)) * Math.sin(turn * i + phase)
  }
  let most = 0
  for (const v of d) most = Math.max(most, Math.abs(v))
  for (let i = 0; i < d.length; i++) d[i] *= 0.6 / most
  return d
}

/** A contact burning: one snap, then sparks on the peaks of the mains. */
export function arcSnap(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = new Float32Array(Math.ceil(sr * 0.24))
  const spit = band(random, sr, 1400, 9000), half = 1 / (2 * BUZZ.mains)
  const strike = (at: number, size: number, decay: number) => {
    const from = Math.floor(at * sr), to = Math.min(d.length, from + Math.ceil(sr * decay * 7))
    for (let i = from; i < to; i++) d[i] += size * spit() * Math.exp(-(i - from) / (sr * decay))
  }
  strike(0.001, 1, 0.0035)
  for (let t = half; t < 0.2; t += half) {
    if (random() < 0.62) strike(t + 0.0025 * random(), (0.25 + 0.5 * random()) * Math.exp(-t / 0.09), 0.0012)
  }
  return level(d, 0.85)
}

/** The lamp standing at (x, z) in the hall. */
export function lampAt(x: number, z: number) {
  return LAMPS.find(lamp => lamp.side * x > 0 && Math.abs(lamp.z - z) < 0.1)
}

/** Follows the brightness the lamp is actually drawn at, so anything that dims
 * or breaks it is heard as well. `arc` is above zero on the step it snaps. */
export function makeLampBuzz(faulty: boolean) {
  let sagging = false
  return (brightness: number): { gain: number; arc: number } => {
    const lit = Math.min(1, Math.max(0, brightness)) || 0
    const was = sagging
    sagging = lit < (sagging ? BUZZ.holds : BUZZ.sags)
    if (lit <= BUZZ.dead) return { gain: 0, arc: 0 }
    if (!faulty) return { gain: BUZZ.steady * lit, arc: 0 }
    // Loudest as the contact lets go, and a lesser tick as it catches again.
    return { gain: BUZZ.loose + BUZZ.strain * (1 - lit), arc: sagging === was ? 0 : sagging ? BUZZ.arc : 0.45 * BUZZ.arc }
  }
}
