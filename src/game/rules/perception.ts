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

// ---------------------------------------------------------------- hearing (Step 47)

/** Tim: hearing. Sounds come from the `noise` events (radius and loudness in NOISE, events.ts, and each gun in GUNS). */
export const HEARING = {
  /** Made below the parapet (in the trenches or the dugout): the walls take this share off the radius. */
  muffle: 0.3,
  /** Seconds a zombie keeps going for a sound it heard; what it heard fades over that time (for "is the new one louder"). */
  memory: 8,
  /** Close enough to where the sound was (m): it has found the place and listens again. */
  arrive: 3,
  /** Sounds zombies pay no mind to: the barrage and the flares are always going on. */
  ignore: ['flare', 'shell'] as string[],
}

/** How loud a sound is where the zombie is: loudness, falling off to nothing at the radius (0 out of range). */
export function heardStrength(radius: number, loudness: number, dx: number, dz: number): number {
  const d = Math.hypot(dx, dz)
  return d >= radius ? 0 : loudness * (1 - d / radius)
}

/** What a zombie heard a while ago, faded: `strength` heard `age` seconds back. */
export function fadedStrength(strength: number, age: number): number {
  return age >= HEARING.memory ? 0 : strength * (1 - age / HEARING.memory)
}

/** Does a new sound of `next` strength win over the one heard (`cur`, already faded)? Louder wins; a tie goes to the new one. */
export function louder(cur: number, next: number): boolean {
  return next > 0 && next >= cur
}

/** A sound's radius once walls are taken into account: `below` = made below the parapet line. */
export function heardRadius(radius: number, below: boolean): number {
  return below ? radius * (1 - HEARING.muffle) : radius
}
