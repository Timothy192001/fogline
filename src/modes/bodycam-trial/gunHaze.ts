// A closed hall keeps the smoke of every shot. Each puff thins out within a
// couple of seconds (discharge.ts), but it has only spread, and from then on
// both flashlights have more to shine through. Shots and seconds. No three
// import, so node can test it.
export const GUN_HAZE = {
  /** Seconds for a shot's smoke to drift from the muzzle out into the hall. */
  spread: 1.6,
  /** Seconds for the hall to lose about two thirds of it through the doors. */
  clears: 32,
  /** Shots hanging in the air at which the beams are two thirds of the way to
   * their thickest. */
  full: 7,
  /** Most each beam's haze can gain, in multiples of its glow in clean air. The
   * wearer's is almost invisible to start with. The partner's is not, and it
   * swings across the lens. */
  own: 7,
  partner: 1.6,
} as const

/** Measured in shots' worth of smoke: still by the pistol, and out in the hall. */
export interface GunHaze { fresh: number; hung: number }

export const cleanAir = (): GunHaze => ({ fresh: 0, hung: 0 })

export const addShot = ({ fresh, hung }: GunHaze): GunHaze => ({ fresh: fresh + 1, hung })

/** Exact over the step, so a slow frame hazes the hall no differently. */
export function drift({ fresh, hung }: GunHaze, dt: number): GunHaze {
  if (dt <= 0) return { fresh, hung }
  const out = 1 / GUN_HAZE.spread, away = 1 / GUN_HAZE.clears
  const left = Math.exp(-out * dt), kept = Math.exp(-away * dt)
  const next = { fresh: fresh * left, hung: hung * kept + fresh * out * (kept - left) / (out - away) }
  // Settle on clean air rather than shrinking towards it for ever.
  return next.fresh + next.hung < 1e-3 ? cleanAir() : next
}

/** How thick the hall is, 0 to 1. Levels off, so emptying magazine after
 * magazine never whites out the picture. */
export const thickness = ({ hung }: GunHaze): number => 1 - Math.exp(-hung / GUN_HAZE.full)

/** Scales a number that other modules may also set. Whatever they last wrote is
 * what gets scaled, never our own result. */
export function makeScaler() {
  let base = NaN, wrote = NaN
  return {
    apply(slot: { value: number }, by: number) {
      if (slot.value !== wrote) base = slot.value
      slot.value = wrote = base * by
    },
    restore(slot: { value: number }) {
      if (slot.value === wrote) slot.value = base
      base = wrote = NaN
    },
  }
}
