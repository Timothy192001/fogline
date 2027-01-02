import type { Scene, Vector3 } from 'three'
import { band, level, seeded } from './foley.ts'
import type { PartnerStep } from './partnerSteps.ts'

/** The slab UVs are world X,Z. Sample the same RGBA bytes as tileSurface
 * at full resolution so the listener's distance can't change a landing. */
export function floorWater(pixels: Uint8Array, side: number) {
  const wrap = (i: number) => ((i % side) + side) % side
  function sample(u: number, v: number, channel: number) {
    const x = u * side - 0.5, y = v * side - 0.5
    const i = Math.floor(x), j = Math.floor(y)
    const row = (n: number) => {
      const start = wrap(n) * side * 4 + channel
      const a = pixels[start + wrap(i) * 4], b = pixels[start + wrap(i + 1) * 4]
      return a + (b - a) * (x - i)
    }
    return (row(j) * (1 - (y - j)) + row(j + 1) * (y - j)) / 255
  }
  return (x: number, z: number) => {
    const fine = sample(x * 1.3, z * 1.3, 1)
    const pool = sample(x * 0.13 + 0.41, z * 0.13 + 0.41, 2)
    const t = Math.max(0, Math.min(1, (pool + 0.1 * (fine - 0.5) - 0.57) / 0.11))
    return t * t * (3 - 2 * t)
  }
}

/** Only the displaced water. The boot already supplies the heel impact. */
export function partnerSplash(sr: number, seed: number) {
  const random = seeded(seed)
  const data = new Float32Array(Math.ceil(0.23 * sr))
  const rush = band(random, sr, 470, 3900), spray = band(random, sr, 2800, 8200)
  for (let i = 0; i < data.length; i++) {
    const t = i / sr
    data[i] = Math.min(1, t / 0.005) * (rush() * Math.exp(-t / 0.025) + 0.42 * spray() * Math.exp(-t / 0.04))
  }
  // Small, rising bubble pops scatter behind the sheet of water.
  for (let n = 0; n < 22; n++) {
    const start = Math.floor(sr * (0.012 + 0.16 * random() ** 1.6))
    const hz = 720 + 2300 * random(), gain = 0.09 + 0.21 * random()
    for (let i = 0; i < 0.045 * sr; i++) {
      const t = i / sr
      data[start + i] += gain * Math.min(1, t / 0.0006) * Math.exp(-t / 0.006) * Math.sin(2 * Math.PI * hz * t * (1 + 6 * t))
    }
  }
  return level(data, 0.72)
}

export function splashMix(water: number, speed: number) {
  // Damp edges darken the tile before there's enough water to throw spray.
  if (water < 0.15) return
  const pace = Math.min(1, speed / 4.15)
  return { volume: water * (0.16 + 0.26 * pace), rate: 0.96 + 0.12 * pace, echo: 0.32 }
}

export function listenForSplashes(scene: Scene, signal: AbortSignal,
  playAt: (at: Vector3, sound: string, mix: { volume: number; rate: number; echo: number }) => void) {
  window.addEventListener('bodycam:partner-step', event => {
    const { at, speed } = (event as CustomEvent<PartnerStep>).detail
    const hall = scene.children.find(o => o.visible && o.name === 'Asylum corridor')
    const mix = splashMix(hall?.userData.waterAt?.(at.x, at.z) ?? 0, speed)
    if (mix) playAt(at, 'partnerSplash', mix)
  }, { signal })
}
