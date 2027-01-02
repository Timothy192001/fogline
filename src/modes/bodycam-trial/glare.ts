import { decayNoise, generator } from './asylum.ts'

// What a torch does to a cheap, unwiped lens. Metres, radians and seconds.
// No three import, so node can test it.
export const GLARE = {
  /** Illuminance at the lens, in lux, that fills about two thirds of the glare. */
  dazzle: 8,
  /** Glint left when the lens is well outside the cone but can see the bulb. */
  spill: 0.1,
  /** A light nearer than this is on the wearer, and faces away from the lens. */
  worn: 0.6,
  /** How far past the edge of the frame a light still washes over it. */
  beyond: 0.4,
  rise: 28, // per second
  fall: 13,
} as const

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** 0 to 1. `candela` is the light's intensity and `off` the angle between
 * its axis and the lens. `cone` is its half angle. */
export function dazzle(candela: number, distance: number, off: number, cone: number): number {
  if (distance < GLARE.worn || candela <= 0 || off >= Math.PI / 2) return 0
  // Full inside the hot centre. Scattered light reaches well outside the cone.
  const aimed = 1 - smooth(cone * 0.2, cone * 2, off)
  const seen = GLARE.spill * Math.cos(off) + (1 - GLARE.spill) * aimed ** 2
  return 1 - Math.exp(-candela * seen / (distance * distance * GLARE.dazzle))
}

/** Fades a light out as it leaves the frame. NDC, -1 to 1 inside it. */
export function framing(x: number, y: number): number {
  return 1 - smooth(1, 1 + GLARE.beyond, Math.max(Math.abs(x), Math.abs(y)))
}

/** Hides the frame or two an occlusion answer takes, and any flicker as an
 * arm crosses the light. Reduced motion turns the flash into a slow swell. */
export function settle(level: number, target: number, dt: number, reducedMotion: boolean): number {
  const rate = (target > level ? GLARE.rise : GLARE.fall) * (reducedMotion ? 0.12 : 1)
  return level + (target - level) * (1 - Math.exp(-rate * Math.max(0, dt)))
}

/** The sharp image of the bulb disappears behind a passing body. Only
 * the diffuse wash lingers on the sensor, at the last visible position. */
export class TorchGlare {
  x = 0
  y = 0
  level = 0
  direct = 0

  update(x: number, y: number, strength: number, visible: boolean, dt: number, reduced: boolean) {
    const target = visible ? strength * framing(x, y) : 0
    if (visible) {
      this.x = x
      this.y = y
      this.direct = settle(this.direct, target, dt, reduced)
    } else {
      // A short fade bridges a missed probe. Keep the slower rise on
      // reacquisition, especially with reduced motion.
      this.direct *= Math.exp(-(reduced ? 40 : 80) * Math.max(0, dt))
    }
    this.level = settle(this.level, target, dt, reduced)
    if (this.level < 0.002) this.level = this.direct = 0
  }
}

/** Seamless RGBA: turbulence for the greasy smears in RGB, and in alpha the
 * dust stuck to the glass, too close to focus so each grain is a soft disc. */
export function lensDirt(side = 256): Uint8Array<ArrayBuffer> {
  const pixels = decayNoise(side), random = generator(0x1e45)
  const dust = new Float32Array(side * side)
  for (let n = 0; n < 130; n++) {
    const radius = side * (0.002 + 0.008 * random() ** 3), weight = 0.2 + 0.8 * random() ** 2
    const cx = random() * side, cy = random() * side, reach = Math.ceil(radius + 1)
    for (let j = -reach; j <= reach; j++) {
      for (let i = -reach; i <= reach; i++) {
        const x = Math.floor(cx) + i, y = Math.floor(cy) + j
        const r = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / radius
        // Out-of-focus discs are a little brighter round the rim.
        const disc = (1 - smooth(0.7, 1.25, r)) * (0.65 + 0.35 * Math.min(1, r) ** 2)
        const at = ((y + side) % side) * side + (x + side) % side
        dust[at] = Math.max(dust[at], weight * disc)
      }
    }
  }
  dust.forEach((d, i) => { pixels[i * 4 + 3] = Math.round(255 * d) })
  return pixels
}
