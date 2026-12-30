import { asylumRandom } from './asylumLayout.ts'

export type Finish = 'paper' | 'plaster' | 'tile' | 'stone' | 'oak' | 'parquet' | 'water' | 'blood'

const clamp = (x: number) => Math.max(0, Math.min(1, x))
const smooth = (x: number) => x * x * (3 - 2 * x)
const fract = (x: number) => x - Math.floor(x)
const tau = Math.PI * 2

// All frequencies are integral on the texture torus. Bump gradients also
// cross the wrap seam, so long flashlight sweeps don't reveal square patches.
export function surfaceMaps(kind: Finish, size = 512) {
  const rng = asylumRandom(95683)
  const values = Float32Array.from({ length: 65536 }, () => rng() - 0.5)
  const hash = (x: number, y: number) => values[(x & 255) + ((y & 255) << 8)]
  function noise(u: number, v: number, w: number, h = w) {
    const x = fract(u) * w, y = fract(v) * h
    const i = Math.floor(x), j = Math.floor(y)
    const a = smooth(x - i), b = smooth(y - j)
    const i1 = (i + 1) % w, j1 = (j + 1) % h
    return (hash(i, j) * (1 - a) + hash(i1, j) * a) * (1 - b)
      + (hash(i, j1) * (1 - a) + hash(i1, j1) * a) * b
  }
  const albedo = new Uint8ClampedArray(size * size * 4)
  const normal = new Uint8ClampedArray(albedo.length)
  const height = new Float32Array(size * size)
  const wet = kind === 'blood' || kind === 'water'
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, p = y * size + x
    const grit = rng() - 0.5
    const cloud = noise(u, v, 4) + 0.58 * noise(u, v, 9) + 0.32 * noise(u, v, 21)
    const fine = noise(u, v, 45) + 0.64 * noise(u, v, 98) + 0.35 * noise(u, v, 220)
    const dirt = cloud + 0.36 * fine + grit * 0.09
    const rot = clamp((dirt - 0.19) * 4)
    let r = 0, g = 0, b = 0, h = 0, rough = 0, alpha = 255
    if (kind === 'paper' || kind === 'plaster') {
      const stripe = noise(u, v, 78, 3) + 0.55 * noise(u, v, 170, 5)
      const spray = dirt + stripe * 0.085
      const peeled = clamp((spray - 0.16) * 22)
      const lip = clamp(1 - Math.abs(spray - 0.15) * 23)
      const crack = clamp(1 - Math.abs(noise(u + dirt * 0.022, v, 5, 3) + fine * 0.038) * 175)
      const leaf = Math.cos(tau * 6 * u + 1.5 * Math.sin(tau * 4 * v)) * Math.cos(tau * 4 * v)
      const print = kind === 'paper' ? (leaf > 0.48 ? -23 : 0) + stripe * 14 : 0
      const value = 174 + print * (1 - peeled) - 62 * peeled + 32 * lip - 48 * rot
        - 43 * crack - 47 * cloud + fine * (34 + peeled * 42) + grit * 26
      r = value + 6
      g = value - 4 - rot * 4
      b = value - 25 + peeled * 17
      h = 0.27 * fine + grit * 0.105 + lip * 0.5 - peeled * 0.65 - crack * 0.4
      rough = 0.82 + 0.12 * peeled + fine * 0.1
    } else if (kind === 'tile' || kind === 'stone') {
      const wall = kind === 'tile'
      const rows = wall ? 18 : 8, cols = wall ? 9 : 8
      const t = v * rows, s = u * cols + (wall ? (Math.floor(t) % 2) * 0.5 : 0)
      const shade = hash(Math.floor(s) % cols, Math.floor(t))
      const dist = Math.min(Math.min(fract(s), 1 - fract(s)) * size / cols,
        Math.min(fract(t), 1 - fract(t)) * size / rows) + fine * 0.85
      const glaze = smooth(clamp((dist - 0.55) * 0.48))
      const chip = clamp((fine + rot * 0.22 - 0.46) * 8) * clamp(1 - dist * 0.16)
      const tile = (wall ? 181 : 136) + shade * 24 - 48 * cloud - 49 * rot + fine * 18
      const value = 69 + (tile - 69) * glaze - chip * 52 + 14 * grit + fine * 32 * (1 - glaze)
      r = value + 1
      g = value + (wall ? 0 : -3)
      b = value - (wall ? 23 : 13)
      h = glaze * (0.81 + shade * 0.19) - chip * 0.53 + fine * 0.05 + cloud * 0.18 + grit * 0.026
      rough = 0.85 - glaze * (wall ? 0.52 : 0.32) + 0.19 * rot + 0.16 * fine
    } else if (wet) {
      const radius = Math.hypot(u - 0.5, (v - 0.5) * 1.36)
      const edge = 0.29 - radius + dirt * 0.25
      alpha = edge > 0 || (radius < 0.44 && fine > 0.56 && edge > -0.2) ? 255 : 0
      const value = 29 + 18 * cloud + 8 * fine
      r = kind === 'blood' ? value * 2.6 : value
      g = kind === 'blood' ? value * 0.39 : value * 0.97
      b = kind === 'blood' ? value * 0.28 : value * 0.89
      rough = 0.12 + fine * 0.06 + clamp(1 - edge * 16) * 0.18
      h = fine * 0.028 + cloud * 0.04 + clamp(edge * 35) * 0.32
    } else {
      let along = v, across = u, gap = 1, tone = 0
      if (kind === 'parquet') {
        // Rotate the square grid 45 degrees. Each diagonal band alternates
        // five-cell planks, with grain running along each individual board.
        const a = (u + v) * 10, c = (v - u) * 10
        const i = Math.floor(a), j = Math.floor(c)
        const horizontal = (i - j + 20) % 10 < 5
        const s = horizontal ? a - j : c - i - 1
        const t = horizontal ? c : a
        const local = fract(s / 10) * 10
        tone = hash((Math.floor(t) + 20) % 10, horizontal ? 1 : 2)
        along = local / 5
        across = fract(t) / 5 + tone * 5
        gap = smooth(clamp(Math.min(local, 5 - local, fract(t), 1 - fract(t)) * 21 + fine * 0.29))
      }
      const warpedAcross = across + noise(across, along, 7, 3) * 0.029
      const grain = noise(warpedAcross, along, 126, 6) + noise(warpedAcross, along, 236, 14) * 0.53
      const rings = Math.sin(tau * (warpedAcross * 66 + grain * 0.4))
      const value = (132 + 46 * grain + 9 * rings + tone * 62 + grit * 16 - cloud * 43
        - rot * 23 + fine * 25) * (0.16 + gap * 0.84)
      r = value
      g = value * 0.78
      b = value * 0.59
      h = gap * (0.71 + 0.23 * tone) + grain * 0.08 + fine * 0.05 + grit * 0.045
      rough = 0.79 - gap * 0.37 + 0.22 * rot + 0.23 * fine + 0.14 * grain
    }
    height[p] = h
    albedo[4 * p] = r
    albedo[4 * p + 1] = g
    albedo[4 * p + 2] = b
    albedo[4 * p + 3] = alpha
    normal[4 * p + 3] = rough * 255
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const a = height[y * size + (x + size - 1) % size] - height[y * size + (x + 1) % size]
    const b = height[((y + size - 1) % size) * size + x] - height[((y + 1) % size) * size + x]
    const k = 127 / Math.sqrt(1 + a * a + b * b)
    const p = (y * size + x) * 4
    normal[p] = 128 + k * a
    normal[p + 1] = 128 + k * b
    normal[p + 2] = 128 + k
  }
  return { albedo, normal, size }
}
