// Zombie senses (plan Step 46: sight; Step 47 adds hearing). Plain rules, tested.
// A zombie sees in a 100° cone. How far depends on the fog and the light: about 30 m in thick fog at night,
// 60 m under a flare, 10 m for a crouched player in the dark. A muzzle flash or a fire near you gives you away;
// crouched in the trench below the sandbags you're hard to see; standing up on the fire step, easy.

/** Tim: the sight cone, how fog and light set the range, and what makes you more or less visible. */
export const SIGHT = {
  /** Full width of the cone (degrees). */
  cone: 100,
  /** Range in fog = k / fog density, kept between min and max (m): 0.013 (thin) -> 32 m, 0.023 (thick) -> 18 m. */
  fog: { k: 0.42, min: 16, max: 45 },
  /** Range under a bright flare (m). */
  flare: 60,
  /** Crouched: this share of the range (night fog ~30 m -> ~10 m). */
  crouch: 0.35,
  /** In the trench below the parapet (not standing on the fire step): this share. */
  hidden: 0.3,
  /** Standing up on the fire step, head and shoulders over the sandbags: this share. */
  onStep: 1.15,
  /** Shooting: the flash shows you for `time` s, range × `mul`. */
  flash: { mul: 1.6, time: 1.2 },
  /** A fire near you (burning zombies, the flamethrower): + this many m at full glow. */
  fire: 20,
  /** Always noticed this close (m), whatever the cone. */
  near: 2.5,
  /** Seconds a zombie keeps after you're out of sight (it goes on to where it saw you). */
  memory: 6,
  /** A zombie that has seen or heard no one shuffles this share of its pace toward the trench. */
  shuffle: 0.8,
}

/** What the light and the player's stance are now. */
export interface Visibility {
  /** The scene's fog density. */
  fog: number
  /** A flare's brightness 0..1. */
  flare: number
  /** Seconds since the player last fired (Infinity: not lately). */
  flashAgo: number
  /** Fire light near the player 0..1. */
  fireGlow: number
  crouched: boolean
  /** In the trench below the parapet line (not up on the fire step). */
  hidden: boolean
  /** Standing up on the fire step. */
  onStep: boolean
}

/** How far a zombie can see the player (m). */
export function sightRange(v: Visibility): number {
  const S = SIGHT
  let r = Math.min(S.fog.max, Math.max(S.fog.min, S.fog.k / Math.max(1e-4, v.fog)))
  if (v.flare > 0) r += (Math.max(r, S.flare) - r) * Math.min(1, v.flare)
  r += S.fire * Math.min(1, v.fireGlow)
  if (v.flashAgo < S.flash.time) r *= S.flash.mul
  if (v.crouched) r *= S.crouch
  if (v.hidden) r *= S.hidden
  else if (v.onStep && !v.crouched) r *= S.onStep
  return r
}

/** Is (px, pz) inside the sight cone of a zombie at (zx, zz) facing `heading` (0 = +z, as zombies turn) and within `range`? */
export function canSee(zx: number, zz: number, heading: number, px: number, pz: number, range: number, cone = SIGHT.cone): boolean {
  const dx = px - zx, dz = pz - zz
  const d = Math.hypot(dx, dz)
  if (d <= SIGHT.near) return true
  if (d > range) return false
  const c = (dx * Math.sin(heading) + dz * Math.cos(heading)) / d
  return c >= Math.cos(((cone / 2) * Math.PI) / 180)
}
