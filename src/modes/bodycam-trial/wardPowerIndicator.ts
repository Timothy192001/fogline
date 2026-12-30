// The ward's red warning lamp and the generator's green pilot share one feed.
// Pure logic only, so it can be tested without three: the module reads the
// pilot material, this file decides how far the red accents fall.

/** Linear RGB, the same shape as a three Color. */
export interface Swatch { r: number; g: number; b: number }

/** Anything with a colour to scale, in practice an unlit lamp material. */
export interface Tinted { readonly color: Swatch }

/** What the pilot shows this frame. Opacity counts only when transparent. */
export interface PilotReading {
  readonly color: Swatch
  readonly opacity?: number
  readonly transparent?: boolean
}

export const INDICATOR = {
  /** After every update (the level flow drives the pilot from onUpdate) and
   * after the lamp mounts in its own pre-render hook at order 0, but before
   * the puddle mirror renders the hall at 95, so the reflection agrees. */
  order: 80,
  /** The pilot is built with a plain white material over its green vertex
   * colours. Anything that powers it down scales that colour. A pilot
   * at or above this luminance means the feed is at full voltage. */
  reference: 1,
  /** Light from the filament falls off faster than the drive. With a square
   * law, the faint glow the pilot keeps on a stopped engine (about 6 %)
   * leaves the red glass black rather than as a dull ember. */
  response: 2,
  /** A cooling filament loses its orange before its red. Green and blue fall
   * by one more power of the drive, so a sagging lamp goes deeper crimson. */
  redden: 1,
} as const

const finite = (v: number) => Number.isFinite(v) ? v : 0
const unit = (v: number) => Math.min(1, Math.max(0, v))

/** Rec. 709 luminance, matching how three weighs linear colour. */
export function luminance({ r, g, b }: Swatch) {
  return 0.2126 * finite(r) + 0.7152 * finite(g) + 0.0722 * finite(b)
}

/** The supply fraction, 0 to 1, as shown by the pilot. A surge never lifts
 * the lamp above its designed level, which sits below the bloom threshold. */
export function pilotDrive(pilot: PilotReading, reference: number = INDICATOR.reference) {
  const alpha = pilot.transparent ? unit(finite(pilot.opacity ?? 1)) : 1
  if (!(reference > 0)) return 1
  return unit(luminance(pilot.color) * alpha / reference)
}

/** Per-channel factors for a filament driven at this fraction. */
export function filament(drive: number): Swatch {
  const d = unit(finite(drive))
  const red = d ** INDICATOR.response
  const cool = red * d ** INDICATOR.redden
  return { r: red, g: cool, b: cool }
}

export interface PowerIndicator<L extends object> {
  /** Call once per frame. Pass the mounted lamp (or undefined) and the pilot
   * reading (undefined when the generator or pilot is missing). Returns the
   * drive applied this frame, or undefined while the lamp shows its own
   * values. */
  sync(lamp: L | undefined, pilot: PilotReading | undefined): number | undefined
  /** Put back every value the indicator changed and forget the lamp. */
  detach(): void
}

/** Track one lamp at a time. The baseline is captured when a lamp is first
 * seen, and every frame is computed from that baseline, never from the
 * values of the previous frame, so a sag and recovery leave no residue. */
export function powerIndicator<L extends object>(accents: (lamp: L) => readonly Tinted[]): PowerIndicator<L> {
  let lamp: L | undefined
  let bound: { target: Tinted; base: Swatch }[] = []
  // Untouched lamps are never written, not even with identical values.
  let dirty = false

  function restore() {
    if (!dirty) return
    for (const { target: { color }, base } of bound) {
      color.r = base.r
      color.g = base.g
      color.b = base.b
    }
    dirty = false
  }

  function bind(next: L | undefined) {
    restore()
    lamp = next
    bound = next ? accents(next).map(target => {
      const { r, g, b } = target.color
      return { target, base: { r, g, b } }
    }) : []
  }

  return {
    sync(next, pilot) {
      if (next !== lamp) bind(next)
      if (!pilot || !bound.length) {
        restore()
        return undefined
      }
      const drive = pilotDrive(pilot)
      const k = filament(drive)
      for (const { target: { color }, base } of bound) {
        color.r = base.r * k.r
        color.g = base.g * k.g
        color.b = base.b * k.b
      }
      dirty = true
      return drive
    },
    detach() {
      bind(undefined)
    },
  }
}
