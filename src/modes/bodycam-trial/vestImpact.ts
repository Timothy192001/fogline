import type { Camera } from 'three'
import { band, level, seeded } from './foley.ts'

interface Point { x: number; z: number }

/** The vest conducts the blow to both channels. Keep a little separation
 * on the struck side, relative to the recording even as the torso turns. */
export function impactPan(wearer: Point, attacker: Point, right: Point) {
  const x = attacker.x - wearer.x, z = attacker.z - wearer.z
  return 0.42 * (x * right.x + z * right.z) / Math.max(0.1, Math.hypot(x, z))
}

export function listenForVestImpact(signal: AbortSignal, wearer: Point, camera: Camera,
  play: (sound: string, mix: { volume: number; echo: number; pan: number }) => void) {
  window.addEventListener('bodycam:struck', event => {
    const attacker = (event as CustomEvent<Point>).detail
    const m = camera.matrixWorld.elements
    const pan = impactPan(wearer, attacker, { x: m[0], z: m[2] })
    play('vestImpact', { volume: 1, echo: 0.06, pan })
  }, { signal })
}

/** A padded blow inches from the mic, followed by the webbing sliding
 * and a loose buckle tapping twice. One voice per hit. */
export function vestImpact(sr: number, seed: number) {
  const random = seeded(seed)
  const data = new Float32Array(Math.ceil(sr * 0.23))
  const slap = band(random, sr, 580, 3500)
  const padding = band(random, sr, 90, 420)
  const cloth = band(random, sr, 440, 2500)
  const buckle = band(random, sr, 1800, 6500)
  const pitch = 125 + 30 * random()
  const first = 0.029 + 0.014 * random(), second = first + 0.032 + 0.021 * random()
  const tap = (s: number) => s < 0 ? 0 : Math.min(1, s / 0.0006) * Math.exp(-s / 0.005)
  for (let i = 0; i < data.length; i++) {
    const t = i / sr
    // The vest flexes, then the resonance drops as it takes the weight.
    const phase = 2 * Math.PI * (pitch * t + 1.15 * (1 - Math.exp(-t / 0.014)))
    const thud = (0.46 * Math.sin(phase) + 3 * padding()) * Math.exp(-t / 0.034)
    const rub = Math.sin(Math.PI * i / data.length) ** 2 * cloth()
    data[i] = Math.min(1, t / 0.0015) * (thud + slap() * Math.exp(-t / 0.009))
      + 0.32 * rub + 0.36 * buckle() * (tap(t - first) + 0.5 * tap(t - second))
  }
  return level(data, 0.85)
}
