import type { Vector3 } from 'three'
import { band, level, seeded } from './foley.ts'

export type RiseContact = { at: Vector3; sound: 'palmBrace' | 'bootPlant' }

/** A short padded slap, then leather dragging under load. The boot seats
 * more heavily and twists on the tile as the wearer pushes upright. */
export function riseSound(sr: number, seed: number, sound: RiseContact['sound']) {
  const boot = sound === 'bootPlant'
  const random = seeded(seed)
  const data = new Float32Array(Math.ceil(sr * (boot ? 0.34 : 0.25)))
  const tap = band(random, sr, 850, boot ? 3400 : 5700)
  const weight = band(random, sr, 85, boot ? 360 : 720)
  const rub = band(random, sr, boot ? 360 : 680, boot ? 1800 : 3100)
  const load = (boot ? 0.026 : 0.009) + 0.005 * random()
  const folds = 2.5 + 2 * random()
  for (let i = 0; i < data.length; i++) {
    const t = i / sr
    const onset = Math.min(1, t / 0.001)
    data[i] = onset * tap() * Math.exp(-t / 0.006)
    if (t < load) continue
    const s = t - load, u = s / (data.length / sr - load)
    const thump = Math.min(1, s / 0.003) * Math.exp(-s / (boot ? 0.046 : 0.026))
    const drag = Math.sin(Math.PI * u) ** 2 * (0.65 + 0.35 * Math.sin(2 * Math.PI * folds * u))
    data[i] += (boot ? 4 : 2) * weight() * thump + 0.48 * rub() * drag
  }
  return level(data, 0.8)
}

export function listenForRise(signal: AbortSignal,
  playAt: (at: Vector3, sound: string, mix: { volume: number; echo: number }) => void) {
  window.addEventListener('bodycam:rise', event => {
    const { at, sound } = (event as CustomEvent<RiseContact>).detail
    playAt(at, sound, sound === 'palmBrace' ? { volume: 0.42, echo: 0.16 } : { volume: 0.63, echo: 0.32 })
  }, { signal })
}
