// Blood on the glass of the chest camera. Positions are in half picture
// heights from the middle of the frame, x right and y up. Metres and seconds
// otherwise. No three import, so node can test it.
import type { Part } from './zombieBrain.ts'

export const WET = {
  full: 0.75, // a wound this near the lens throws all it has back at it
  reach: 1.6, // and one this far away throws nothing
  clear: 0.36, // radius around the point of aim that is never covered
  most: 20, // marks on the glass at once. The oldest goes first.
  thins: 7, // seconds before a mark starts to go
  gone: 13,
} as const

type Random = () => number

export interface Mark {
  /** x as a share of half the picture's width, so it survives a resize. */
  x: number
  y: number
  /** Radius of a drop, or half the length of a smear. */
  size: number
  /** How far it runs down the glass. */
  run: number
  /** Which way a hand dragged it, in radians. Null for a drop. */
  drag: number | null
}

/** Drops thrown back by a round that goes in at arm's length. */
const DROPS: Record<Part, number> = { head: 10, torso: 7, limb: 3 }

/** Somewhere on the glass, whole and clear of the point of aim. */
function spot(size: number, angle: number, out: number, aspect: number) {
  const c = Math.cos(angle), s = Math.sin(angle)
  const edge = Math.min(aspect / Math.max(1e-6, Math.abs(c)), 1 / Math.max(1e-6, Math.abs(s)))
  const near = WET.clear + size
  const r = near + Math.max(0, edge - near) * out
  return { x: c * r / aspect, y: s * r }
}

export function backspray(part: Part, distance: number, aspect: number, gore: number, random: Random): Mark[] {
  const t = Math.min(1, Math.max(0, (WET.reach - distance) / (WET.reach - WET.full)))
  const count = Math.round(DROPS[part] * t * gore)
  return Array.from({ length: count }, () => {
    // Mostly flecks. A few are heavy enough to run.
    const size = 0.012 + 0.062 * random() ** 2.5
    const at = spot(size, 2 * Math.PI * random(), Math.sqrt(random()), aspect)
    // A run that would cross the point of aim stops short of it.
    const run = size > 0.034 && (at.y < 0 || Math.abs(at.x * aspect) > WET.clear + size) ? size * (2 + 5 * random()) : 0
    return { ...at, size, run, drag: null }
  })
}

/** What a clawing hand leaves. `across` is 1 when it travels to the zombie's
 * own left, which is the right of the picture. It starts high and drags low. */
export function handSmear(across: number, aspect: number, gore: number, random: Random): Mark[] {
  if (gore <= 0) return []
  const size = (0.3 + 0.12 * random()) * Math.sqrt(gore)
  // On a tall phone there is only room for it above the point of aim.
  const steep = Math.acos(Math.min(1, 0.7 * aspect / (WET.clear + size)))
  const lean = Math.max(steep, 0.35 + 0.5 * random()), slope = 0.45 + 0.5 * random()
  const at = spot(size, across > 0 ? Math.PI - lean : lean, 0.3 * random(), aspect)
  return [{ ...at, size, run: 0, drag: across > 0 ? -slope : slope - Math.PI }]
}

/** 1 while wet, falling to 0 as it thins and drains off the glass. */
export function remains(age: number): number {
  const t = Math.min(1, Math.max(0, (age - WET.thins) / (WET.gone - WET.thins)))
  return 1 - t * t * (3 - 2 * t)
}
