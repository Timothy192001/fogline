// A round that meets a hard surface at a shallow angle skips off and carries
// on down the hall. Metres, seconds and radians. No three import, so node can test it.
import { band, level, seeded } from './foley.ts'
import type { Kind, Vec } from './impacts.ts'

export const RICOCHET = {
  /** Steepest angle to the surface that still skips. Tile over concrete turns
   * a pistol round better than plaster over brick. Timber mostly swallows it. */
  steepest: { tile: 0.42, plaster: 0.28, wood: 0.16, iron: 0.6 } satisfies Record<Kind, number>,
  /** It leaves flatter than it came in, by this share of the angle. */
  flatten: [0.25, 0.55],
  /** Either way off its line, for a slug that is no longer round. */
  stray: 0.07,
  /** Share of its speed left after the shallowest skip and the steepest. */
  keep: [0.8, 0.4],
  muzzle: 360,
  sound: 343,
  whine: { volume: 4, echo: 1.3 },
} as const

export interface Skip { way: Vec; /** Share of its speed the round still has. */ keep: number }

/** `way` and `normal` are unit vectors, with the normal facing the shooter. */
export function ricochet(way: Vec, normal: Vec, kind: Kind, random: () => number): Skip | null {
  const into = -(way[0] * normal[0] + way[1] * normal[1] + way[2] * normal[2])
  const flat = Math.sqrt(1 - Math.min(1, into * into))
  // Not every tile is sound, so the limit wanders a little from shot to shot.
  const steep = Math.asin(Math.min(1, into)) / (RICOCHET.steepest[kind] * (0.85 + 0.15 * random()))
  if (!(into > 0 && steep < 1)) return null
  const [a, b] = RICOCHET.flatten, [most, least] = RICOCHET.keep
  const rise = Math.asin(into) * (a + (b - a) * random()), turn = RICOCHET.stray * (2 * random() - 1)
  const along = way.map((k, i) => (k + into * normal[i]) / flat)
  const side = [
    normal[1] * along[2] - normal[2] * along[1],
    normal[2] * along[0] - normal[0] * along[2],
    normal[0] * along[1] - normal[1] * along[0],
  ]
  return {
    way: along.map((k, i) => Math.cos(rise) * (Math.cos(turn) * k + Math.sin(turn) * side[i]) + Math.sin(rise) * normal[i]) as unknown as Vec,
    keep: most + (least - most) * steep,
  }
}

/** Seconds until each sound gets back to the chest, for a shot fired `age` ago.
 * `out` is lens to skip, `on` is skip to the second strike, `back` is from
 * there to the lens. */
export function ricochetDelays(out: number, on: number, back: number, keep: number, age: number) {
  const { muzzle, sound } = RICOCHET
  return {
    whine: Math.max(0, out / muzzle + out / sound - age),
    land: Math.max(0, out / muzzle + on / (muzzle * keep) + back / sound - age),
  }
}

/** The slug tumbles away end over end. It always flies from the wearer, so the
 * pitch only falls. Short and dry: the hall's echo draws it out. */
export function ricochetWhine(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = new Float32Array(Math.ceil(sr * 0.5))
  const air = band(random, sr, 1500, 5200)
  const high = 2500 + 1300 * random(), low = high * (0.42 + 0.12 * random())
  const tumble = 2 * Math.PI * (95 + 80 * random())
  let phase = 0
  for (let i = 0; i < d.length; i++) {
    const t = i / sr
    phase += 2 * Math.PI * (low + (high - low) * Math.exp(-t / 0.11)) / sr
    const flutter = 0.62 + 0.38 * Math.sin(tumble * t * (1 - 0.5 * t))
    const tone = Math.sin(phase) + 0.35 * Math.sin(2.02 * phase) + 0.9 * air()
    d[i] = tone * flutter * Math.min(1, t / 0.003) * Math.exp(-t / 0.11) * Math.min(1, (d.length - i) / (0.02 * sr))
  }
  return level(d, 0.8)
}

/** Sent as `bodycam:ricochet` a frame after the shot. Points are [x, y, z]. */
export interface Ricochet {
  from: Vec
  /** Where it ended up, and the name of the mesh there. */
  to: Vec
  mesh: string
  keep: number
  /** Seconds since the shot. */
  age: number
}
