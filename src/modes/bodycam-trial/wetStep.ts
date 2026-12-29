import { FOLEY, band, level, seeded, stepPhase } from './foley.ts'

// Shared by the tile shader and the boot sampling its standing water.
export const WATER = { scale: 0.13, offset: 0.41, fine: 1.3, detail: 0.1, edge: 0.57, deep: 0.68 }

/** Sample the existing RGBA decay map like a repeating, linearly filtered
 * DataTexture. Each landing reads two bilinear samples without a GPU readback. */
export function waterAt(pixels: Uint8Array, side: number, x: number, z: number) {
  function sample(scale: number, offset: number, channel: number) {
    const u = (x * scale + offset) * side - 0.5, v = (z * scale + offset) * side - 0.5
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j
    const wrap = (n: number) => ((n % side) + side) % side
    const read = (s: number, t: number) => pixels[4 * (wrap(t) * side + wrap(s)) + channel]
    const row = (t: number) => read(i, t) * (1 - a) + read(i + 1, t) * a
    return (row(j) * (1 - b) + row(j + 1) * b) / 255
  }
  const height = sample(WATER.scale, WATER.offset, 2) + WATER.detail * (sample(WATER.fine, 0, 1) - 0.5)
  const t = Math.max(0, Math.min(1, (height - WATER.edge) / (WATER.deep - WATER.edge)))
  return t * t * (3 - 2 * t)
}

interface XZ { x: number; z: number }
interface Walker { position: XZ; velocity: XZ; stride: number; speed: number; yaw: number }
export interface WetStep extends XZ { water: number; speed: number }

/** At most 27 cm per host tick, well short of a second landing. Back up
 * along this frame's motion so a slow frame cannot jump a puddle edge. */
export function wetStep(from: number, player: Walker, pixels: Uint8Array, side: number): WetStep | undefined {
  const phase = stepPhase(player.stride), step = Math.floor(phase)
  if (player.speed <= 0 || step <= Math.floor(stepPhase(from))) return
  const back = (phase - step) * FOLEY.strideLength / (2 * player.speed)
  const offset = step % 2 ? 0.1 : -0.1
  const x = player.position.x - player.velocity.x * back + offset * Math.cos(player.yaw)
  const z = player.position.z - player.velocity.z * back - offset * Math.sin(player.yaw)
  const water = waterAt(pixels, side, x, z)
  if (water > 0) return { x, z, water, speed: player.speed }
}

/** Water pushed out by the sole, then small droplets falling back. The
 * regular boot still supplies the weight of the heel. */
export function splash(sr: number, seed: number) {
  const random = seeded(seed), d = new Float32Array(Math.ceil(sr * 0.29))
  const spray = band(random, sr, 950, 7300)
  for (let i = 0; i < d.length; i++) {
    const t = i / sr
    d[i] = spray() * Math.min(1, t / 0.007) * Math.exp(-t / 0.045)
  }
  for (let n = 0; n < 32; n++) {
    const at = Math.floor(sr * (0.012 + 0.2 * random() ** 2))
    const pitch = 450 + 2400 * random(), gain = 0.07 + 0.17 * random()
    for (let i = 0; i < sr * 0.06; i++) {
      const t = i / sr
      d[at + i] += gain * Math.sin(2 * Math.PI * pitch * t * (1 + 4 * t)) * Math.exp(-t / 0.009)
    }
  }
  return level(d, 0.75)
}
