import { PUDDLES } from './puddles.ts'

// Sample the floor's actual decay texture at its base level so that
// camera distance and mip selection never decide whether a boot is wet.
export const DECAY_SIDE = 256

/** RepeatWrapping + LinearFilter. Texel centres sit half a pixel in from
 * the edge, and both neighbours wrap, including at negative world Z. */
function sample(pixels: Uint8Array, u: number, v: number, channel: number) {
  const side = DECAY_SIDE
  const x = u * side - 0.5, y = v * side - 0.5
  const i = Math.floor(x), j = Math.floor(y)
  const fx = x - i, fy = y - j
  const mask = side - 1
  const left = i & mask, right = (i + 1) & mask
  const top = (j & mask) * side, bottom = ((j + 1) & mask) * side
  const a = pixels[(top + left) * 4 + channel] * (1 - fx) + pixels[(top + right) * 4 + channel] * fx
  const b = pixels[(bottom + left) * 4 + channel] * (1 - fx) + pixels[(bottom + right) * 4 + channel] * fx
  return (a * (1 - fy) + b * fy) / 255
}

/** tileSurface in asylumMaterials.ts. The slab's top UVs are world X,Z. */
export function floorWater(pixels: Uint8Array, x: number, z: number) {
  const fine = sample(pixels, x * 1.3, z * 1.3, 1)
  const pool = sample(pixels, x * 0.13 + 0.41, z * 0.13 + 0.41, 2)
  const t = Math.max(0, Math.min(1, (pool + 0.1 * (fine - 0.5) - 0.57) / (0.68 - 0.57)))
  return t * t * (3 - 2 * t)
}

export interface Receiver {
  hall: number
  floor: number
  pixels: Uint8Array
  mirror?: {
    mirror?: { value: unknown }
    mirrorLevel?: { value: number }
    rings?: { value: Float32Array }
  }
}

interface Landing {
  hall: number
  floor: number
  x: number
  z: number
  strength: number
}

export class PartnerPuddleRings {
  private pending?: Landing
  private lastTime = -Infinity
  private lastHall?: number

  get queued() { return !!this.pending }

  land(receiver: Receiver, time: number, at: { x: number; z: number }, speed: number) {
    const { hall, floor } = receiver
    const { x, z } = at
    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(speed) || speed < 0) return
    // makePartnerSteps admits at most one landing per 0.2 s across both
    // ankles. Keep one frame's contact, including across duplicate dispatches.
    if (this.lastHall === hall && time - this.lastTime < 0.2) return
    this.lastHall = hall
    this.lastTime = time
    const water = floorWater(receiver.pixels, x, z)
    if (water <= 0.01) return
    const strength = water * (0.14 + 0.12 * Math.min(1, speed / 4.15))
    this.pending = { hall, floor, x, z, strength }
  }

  flush(receiver?: Receiver) {
    const step = this.pending
    this.pending = undefined
    if (!step || receiver?.hall !== step.hall || receiver.floor !== step.floor) return
    const mirror = receiver.mirror
    if (!mirror?.mirror?.value || !mirror.mirrorLevel || !(mirror.mirrorLevel.value > 0)) return
    const data = mirror.rings?.value
    if (!(data instanceof Float32Array) || data.length !== PUDDLES.rings * 4) return

    // Rings.add owns the advancing cursor and can evict a live ring. Borrow
    // only a silent slot, starting opposite the cursor's initial position.
    // Rings.advance and ringSlope then own the entire lifetime of this wave.
    for (let i = data.length - 4; i >= 0; i -= 4) {
      if (data[i + 3] !== 0) continue
      data[i] = step.x
      data[i + 1] = step.z
      data[i + 2] = 0
      data[i + 3] = step.strength
      return
    }
  }
}
