import { clamp01, rng } from './handling.ts'

export type Quality = 'auto' | 'low' | 'medium' | 'high'
export type Finish = 'walnut' | 'blued' | 'brass' | 'polymer' | 'mud' | 'grime'

export function budget(quality: Quality) {
  return quality === 'auto' || quality === 'low'
    ? { side: 128, cases: 6, smoke: 10 }
    : { side: 256, cases: 14, smoke: 24 }
}

// Linear albedo multipliers and packed relief (R), roughness (G), metalness
// (B). Separate channels keep a polished scratch bright under grazing light
// and a pit dark even when it interrupts the same straight machining mark.
export function finishTile(finish: Finish, quality: Quality, seed = 97) {
  const { side } = budget(quality)
  const random = rng(seed)
  const color = new Uint8Array(side * side * 4)
  const surface = new Uint8Array(color.length)
  const metal = finish === 'blued' || finish === 'brass'
  const tau = 2 * Math.PI
  const byte = (x: number) => Math.round(255 * clamp01(x))
  const field = new Float32Array(16 * 16).map(random)
  function noise(x: number, y: number) {
    const i = Math.floor(x), j = Math.floor(y)
    const at = (a: number, b: number) => field[(a & 15) + 16 * (b & 15)]
    const u = x - i, v = y - j
    return (1 - v) * ((1 - u) * at(i, j) + u * at(i + 1, j)) +
      v * ((1 - u) * at(i, j + 1) + u * at(i + 1, j + 1))
  }
  for (let y = 0; y < side; y++) {
    const line = random()
    for (let x = 0; x < side; x++) {
      const u = x / side, v = y / side
      const grain = random(), cloud = noise(u * 16, v * 16)
      const grit = noise(64 * u, 64 * v)
      let value: number, height: number, rough: number, spec = 0
      if (finish === 'walnut') {
        const phase = 23 * v + 0.48 * Math.sin(tau * (u + v)) + 0.17 * Math.sin(tau * (2 * u - v))
        const fibre = (0.5 + 0.5 * Math.sin(tau * phase)) ** 4
        const pore = grain < 0.03 ? 0.28 : 0
        value = 0.68 + 0.2 * cloud + 0.12 * line - 0.26 * fibre - pore
        height = 0.62 - 0.13 * fibre - pore + grain * 0.06
        rough = 0.29 + fibre * 0.12 + pore + grit * 0.09
      } else if (metal) {
        const rub = line > 0.89 && cloud > 0.54 ? 0.27 : 0
        const oxide = clamp01((cloud - 0.68) * 3) * grit
        value = 0.68 + 0.12 * line + grain * 0.08 + rub - oxide * 0.31
        height = 0.48 + 0.06 * grain - rub * 0.32 - oxide * 0.12
        rough = 0.34 + 0.12 * grain - rub * 0.66 + oxide * 0.42
        spec = 0.91 - 0.51 * oxide
      } else if (finish === 'polymer') {
        height = 0.23 + 0.49 * grain + grit * 0.24
        rough = 0.84 - height * 0.18
        value = 0.76 + grain * 0.17
      } else {
        const wet = clamp01((cloud - 0.38) * 2.3)
        height = 0.18 + cloud * 0.36 + grit * 0.25 + grain * 0.2
        rough = 0.96 - wet * 0.47
        value = 0.52 + height * 0.44 - wet * 0.28
      }
      const offset = 4 * (x + side * y)
      const tone = byte(value)
      color[offset] = color[offset + 1] = color[offset + 2] = tone
      color[offset + 3] = finish === 'grime' ? byte((cloud * 0.75 + grit * 0.25 - 0.56) * 6) : 255
      surface[offset] = byte(height)
      surface[offset + 1] = byte(rough)
      surface[offset + 2] = byte(spec)
      surface[offset + 3] = 255
    }
  }
  return { side, color, surface }
}
