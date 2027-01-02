// A dropped magazine meeting the water on the floor. Metres, seconds and
// radians, Y up. No three import, so node can test it.
//
// Nothing here talks to the drop itself. It watches the "Spent magazines"
// instances the way the picture sees them, after modules/magazineDrop.ts has
// stepped them, and works out from those poses alone when one first touches
// the tiles. A wet landing then borrows one idle ring of the floor's ripple
// buffer (modules/puddles.ts), the same ring a footfall would use.
import { generator } from './asylum.ts'
import { DROP } from './magazineDrop.ts'
import { PUDDLES } from './puddles.ts'

export const CONTACT = {
  /** The lowest corner this close to the floor is touching it (metres). */
  touch: 0.003,
  /** After landing, a lowest corner this high above the floor means the slot
   * has been handed a new magazine. A bounce off the tiles reaches a few
   * centimetres; a magazine leaving the pistol starts near a metre up. */
  rearm: 0.3,
  /** A slot whose middle jumps further than this in one frame, plus the
   * fastest a magazine flies (m/s) times the frame, holds a new one. */
  leap: 0.3,
  fastest: 12,
  /** The drop lets go at no less than this speed downward (magazineDrop.ts
   * `release`). The first frame of a fall has nothing to measure it from. */
  release: -0.35,
  /** Below this impact speed (m/s) it is set down, not dropped. */
  gentle: 0.6,
  /** Ring strength per m/s of impact and its ceiling. The player's bootstep
   * is 0.16 + 0.05 per m/s of walking and a zombie's 0.28, so even a magazine
   * thrown down hard stirs the water less than a boot. */
  perSpeed: 0.02,
  most: 0.1,
  /** How wet the tile must be, 0..1 as the floor shader's `water` term. */
  wet: 0.4,
} as const

/** Within this of level (about a degree), an axis counts as lying flat. */
const LEVEL = 0.02

/** Where one instance sits, read from its column-major matrix. */
export interface Pose {
  /** Middle of the magazine. */
  x: number
  y: number
  z: number
  /** How far its lowest corner reaches below the middle. */
  reach: number
  /** The lowest corner across the floor, relative to the middle. */
  dx: number
  dz: number
}

export function emptyPose(): Pose {
  return { x: 0, y: 0, z: 0, reach: 0, dx: 0, dz: 0 }
}

/** Read slot `slot` of a packed instance matrix array. The magazine is drawn
 * in millimetres, so its matrix carries a uniform scale; the rotation is the
 * columns divided by it. Returns false for an empty slot (drawn at no size)
 * or a matrix that isn't finite. */
export function readPose(matrices: ArrayLike<number>, slot: number, out: Pose): boolean {
  const o = slot * 16
  if (o + 16 > matrices.length) return false
  const scale = Math.hypot(matrices[o], matrices[o + 1], matrices[o + 2])
  if (!(scale > 1e-9) || !Number.isFinite(scale)) return false
  let reach = 0, dx = 0, dz = 0
  for (let axis = 0; axis < 3; axis++) {
    const c = o + axis * 4, half = DROP.half[axis]
    const ux = matrices[c] / scale, uy = matrices[c + 1] / scale, uz = matrices[c + 2] / scale
    reach += half * Math.abs(uy)
    // Towards whichever end of this axis points down. A level axis adds
    // nothing, so a face or an edge flat on the floor lands on its middle,
    // and float noise in a flat pose doesn't throw it to one end.
    const down = -Math.min(1, Math.max(-1, uy / LEVEL)) * half
    dx += down * ux
    dz += down * uz
  }
  out.x = matrices[o + 12]
  out.y = matrices[o + 13]
  out.z = matrices[o + 14]
  out.reach = reach
  out.dx = dx
  out.dz = dz
  return [out.x, out.y, out.z, reach, dx, dz].every(Number.isFinite)
}

/** First touch of the floor by one magazine. */
export interface Landing {
  slot: number
  /** Where the lowest corner met the floor. */
  x: number
  z: number
  /** Downward speed at the touch (m/s). */
  speed: number
  /** Seconds between the touch and the end of this frame. */
  age: number
}

interface Track {
  phase: 'empty' | 'falling' | 'down'
  /** The floor it is falling to, from when it was first seen. */
  floor: number
  pose: Pose
  /** Vertical speed of the middle at the last sample. */
  vy: number
}

const freshTrack = (): Track => ({ phase: 'empty', floor: 0, pose: emptyPose(), vy: 0 })

/** Follows each slot of the spent magazine pool from frame to frame and
 * reports the first floor contact of each magazine that is seen falling.
 *
 * A slow frame can hold the whole strike: the drop steps at 240 Hz, so by the
 * time the frame is drawn the magazine may be on its way back up. The middle
 * flies on a parabola between samples, so if that parabola would have taken
 * the lowest corner through the floor within the frame, it touched, and the
 * root of the parabola says when and where. Later bounces and the slide to
 * rest are ignored until the slot is handed a new magazine. */
export class LandingTracker {
  private readonly tracks: Track[] = []
  private readonly seen = emptyPose()

  /** `floor` is the height the drop lets new magazines fall to (the player's
   * feet when it lets go). */
  observe(matrices: ArrayLike<number>, count: number, dt: number, floor: number): Landing[] {
    const landings: Landing[] = []
    const slots = Math.max(0, Math.min(count, Math.floor(matrices.length / 16)))
    while (this.tracks.length < slots) this.tracks.push(freshTrack())
    for (let slot = this.tracks.length - 1; slot >= slots; slot--) this.tracks[slot].phase = 'empty'
    for (let slot = 0; slot < slots; slot++) {
      const track = this.tracks[slot], p = this.seen
      if (!readPose(matrices, slot, p)) {
        track.phase = 'empty'
        continue
      }
      if (track.phase !== 'empty' && this.replaced(track, p, dt)) track.phase = 'empty'
      if (track.phase === 'empty') {
        this.begin(track, p, floor)
        continue
      }
      if (track.phase === 'falling') {
        const landing = this.fall(track, p, dt)
        if (landing) landings.push({ slot, ...landing })
      }
      copyPose(p, track.pose)
    }
    return landings
  }

  /** Forget every slot, e.g. when the pool itself has gone. */
  reset() {
    this.tracks.length = 0
  }

  private replaced(track: Track, p: Pose, dt: number) {
    const last = track.pose
    const jump = Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z)
    if (jump > CONTACT.leap + CONTACT.fastest * Math.max(0, dt)) return true
    return track.phase === 'down' && p.y - p.reach - track.floor > CONTACT.rearm
  }

  /** A magazine first seen already on the floor landed before anyone watched. */
  private begin(track: Track, p: Pose, floor: number) {
    track.floor = floor
    track.phase = p.y - p.reach - floor <= CONTACT.touch ? 'down' : 'falling'
    track.vy = CONTACT.release
    copyPose(p, track.pose)
  }

  private fall(track: Track, p: Pose, dt: number): Omit<Landing, 'slot'> | null {
    const g = DROP.gravity, last = track.pose, floor = track.floor
    const span = Math.max(0, dt)
    // Height of the lowest corner above the floor, t seconds into this frame,
    // had nothing stopped it. Its turning is taken as steady across the frame.
    const height = (t: number) => last.y + track.vy * t - 0.5 * g * t * t
      - (span > 0 ? last.reach + (p.reach - last.reach) * t / span : p.reach) - floor
    const seen = p.y - p.reach - floor
    const through = height(span)
    if (seen > CONTACT.touch && through > CONTACT.touch) {
      if (span > 0) track.vy = (p.y - last.y) / span - 0.5 * g * span
      return null
    }
    // The parabola is a downturned curve less a straight line, so it crosses
    // zero once on the way down. If it never reaches zero the pose shows the
    // touch anyway: take the end of the frame.
    let t = span
    if (span > 0 && height(0) > 0 && through <= 0) {
      let a = 0, b = span
      for (let i = 0; i < 40; i++) {
        const m = (a + b) / 2
        if (height(m) > 0) a = m
        else b = m
      }
      t = b
    }
    track.phase = 'down'
    const u = span > 0 ? t / span : 1
    const x0 = last.x + last.dx, z0 = last.z + last.dz
    const x1 = p.x + p.dx, z1 = p.z + p.dz
    return {
      x: x0 + (x1 - x0) * u,
      z: z0 + (z1 - z0) * u,
      speed: Math.max(0, -(track.vy - g * t)),
      age: span - t,
    }
  }
}

function copyPose(from: Pose, to: Pose) {
  to.x = from.x
  to.y = from.y
  to.z = from.z
  to.reach = from.reach
  to.dx = from.dx
  to.dz = from.dz
}

/** How hard the water is stirred by an impact at this speed. 0 for none. */
export function ringStrength(speed: number): number {
  if (!(speed >= CONTACT.gentle)) return 0
  return Math.min(CONTACT.most, CONTACT.perSpeed * speed)
}

/** First idle ring of a floor ripple buffer (x, z, age, strength per ring),
 * or -1 when every ring is spreading from somewhere. */
export function freeRing(rings: ArrayLike<number>): number {
  const count = Math.floor(rings.length / 4)
  for (let i = 0; i < count; i++) if (!(rings[i * 4 + 3] > 0)) return i
  return -1
}

/** What lies under a landing. */
export interface Ground {
  /** The floor is drawing its reflection, and the ring buffer is the one it reads. */
  reflecting: boolean
  /** The first thing under the corner is the tiled floor (not paper, boards, iron). */
  tile: boolean
  /** The floor shader's `water` at that spot, 0..1. NaN if not known yet. */
  wetness: number
}

/** Start a ring where a magazine landed in standing water. Only an idle ring
 * is taken, so footfalls still spreading are never cut short. Returns the
 * ring used, or -1 for none. */
export function splash(landing: Landing, ground: Ground, rings: Float32Array): number {
  if (!ground.reflecting || !ground.tile || !(ground.wetness >= CONTACT.wet)) return -1
  if (rings.length !== PUDDLES.rings * 4) return -1
  const strength = ringStrength(landing.speed)
  if (!strength || !(landing.age >= 0) || landing.age >= PUDDLES.life) return -1
  if (![landing.x, landing.z].every(Number.isFinite)) return -1
  const ring = freeRing(rings)
  if (ring < 0) return -1
  rings[ring * 4] = landing.x
  rings[ring * 4 + 1] = landing.z
  rings[ring * 4 + 2] = landing.age
  rings[ring * 4 + 3] = strength
  return ring
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** The floor shader's standing water, worked out on the CPU from the same
 * turbulence texture (asylum.ts `decayNoise`) that the tiles sample:
 *
 *   water = smoothstep(0.57, 0.68, decay(p * 0.13 + 0.41).b + 0.1 * (decay(p * 1.3).g - 0.5))
 *
 * with p the floor's (x, z) in metres. Only the two channels it reads are
 * built, a few rows at a time, so it never stalls a frame. */
export class FloorWater {
  readonly side: number
  /** Green then blue, 8-bit like the texture. */
  private readonly channels: Uint8Array[]
  private readonly fields: Float32Array[]
  private readonly lattices: Float32Array[][]
  private readonly weights: number[] = []
  /** Rows of (channel, octave) still to add up, then one finish step. */
  private done = 0
  private readonly total: number

  constructor(side = 256) {
    this.side = side
    // Draw every lattice the texture draws, in its order, red included, so
    // green and blue come out the same numbers.
    const random = generator(0x5a11)
    const all: Float32Array[][] = []
    for (let channel = 0; channel < 3; channel++) {
      const octaves: Float32Array[] = []
      for (let cells = 4, weight = 1; cells <= side / 4; cells *= 2, weight *= 0.55) {
        octaves.push(Float32Array.from({ length: cells * cells }, random))
        if (channel === 0) this.weights.push(weight)
      }
      all.push(octaves)
    }
    this.lattices = [all[1], all[2]]
    this.fields = [new Float32Array(side * side), new Float32Array(side * side)]
    this.channels = [new Uint8Array(side * side), new Uint8Array(side * side)]
    this.total = 2 * this.weights.length * side
  }

  get ready() { return this.done > this.total }

  /** Add up to `rows` more rows. Returns true once the map is complete. */
  build(rows = Infinity): boolean {
    const { side, weights } = this
    for (let n = 0; n < rows && this.done < this.total; n++, this.done++) {
      const y = this.done % side, task = Math.floor(this.done / side)
      const which = Math.floor(task / weights.length), octave = task % weights.length
      const cells = 4 << octave, weight = weights[octave]
      const lattice = this.lattices[which][octave], field = this.fields[which]
      const v = y * cells / side, j = Math.floor(v), fy = (v - j) ** 2 * (3 - 2 * (v - j))
      const l = (j + 1) % cells
      for (let x = 0; x < side; x++) {
        const u = x * cells / side, i = Math.floor(u), fx = (u - i) ** 2 * (3 - 2 * (u - i))
        const k = (i + 1) % cells
        const top = lattice[j * cells + i] * (1 - fx) + lattice[j * cells + k] * fx
        const low = lattice[l * cells + i] * (1 - fx) + lattice[l * cells + k] * fx
        field[y * side + x] += weight * (top * (1 - fy) + low * fy)
      }
    }
    if (this.done === this.total) this.finish()
    return this.ready
  }

  /** Stretch each field to the full 0..255 range, as the texture does. */
  private finish() {
    this.fields.forEach((field, c) => {
      let least = Infinity, most = -Infinity
      for (const f of field) { least = Math.min(least, f); most = Math.max(most, f) }
      const out = this.channels[c]
      field.forEach((f, i) => { out[i] = Math.round(255 * (f - least) / (most - least)) })
      this.fields[c] = new Float32Array(0) // only the 8-bit map is read from here on
    })
    this.done++
  }

  /** One 8-bit texel, 0..255. Channel 1 is green, 2 blue. */
  texel(channel: 1 | 2, x: number, y: number): number {
    return this.channels[channel - 1][y * this.side + x]
  }

  /** Linear filtered, repeating, as the GPU reads it at full detail. */
  sample(channel: 1 | 2, u: number, v: number): number {
    const { side } = this, data = this.channels[channel - 1]
    const tx = u * side - 0.5, ty = v * side - 0.5
    const i = Math.floor(tx), j = Math.floor(ty), fx = tx - i, fy = ty - j
    const wrap = (n: number) => ((n % side) + side) % side
    const i0 = wrap(i), i1 = wrap(i + 1), j0 = wrap(j) * side, j1 = wrap(j + 1) * side
    const top = data[j0 + i0] * (1 - fx) + data[j0 + i1] * fx
    const low = data[j1 + i0] * (1 - fx) + data[j1 + i1] * fx
    return (top * (1 - fy) + low * fy) / 255
  }

  /** Standing water at a floor point, 0..1. NaN until the map is built. */
  at(x: number, z: number): number {
    if (!this.ready || !Number.isFinite(x) || !Number.isFinite(z)) return NaN
    const pool = this.sample(2, x * 0.13 + 0.41, z * 0.13 + 0.41)
    const fine = this.sample(1, x * 1.3, z * 1.3)
    return smoothstep(0.57, 0.68, pool + 0.1 * (fine - 0.5))
  }
}
