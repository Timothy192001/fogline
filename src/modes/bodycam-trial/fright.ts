// The wearer's jolt on finding a zombie already on top of them. They only ever
// arrive from behind, so it happens on turning round. Metres, seconds and
// radians on the floor plane. No three import, so node can test it.
export const FRIGHT = {
  near: 1.1, // full strength at this range
  range: 2.8, // and none past this one
  // Cosines off the middle of the picture: noticed anywhere in the first, and
  // only jumped at once inside the second.
  glimpse: 0.5,
  stare: 0.8,
  notice: 7.5, // further off than this, in the dark, it has not been seen coming
  forget: 1.6, // seconds out of sight before finding it there is news again
  sudden: 0.5, // in view for longer than this, it crept up. No jump.
  rest: 5, // seconds before the wearer can be caught out again
  delay: 0.1, // eye to muscle
  rise: 0.075,
  length: 0.95,
  back: 0.075,
  up: 0.016,
  pitch: 0.034,
  roll: 0.06,
} as const

const F = FRIGHT

export interface Threat<T> { id: T; x: number; z: number }
/** (fx, fz) is the unit way the lens points along the floor. */
export interface Lens { x: number; z: number; fx: number; fz: number }
export interface Jolt {
  /** 0 to 1, by how close it was. */
  strength: number
  /** Unit way along the floor from the zombie to the wearer. */
  x: number
  z: number
  /** Which side of the picture it stood on, -1 left to 1 right. */
  side: number
}

/** Knows which zombies the wearer has already seen, and returns a jolt on the
 * step one is found much too close. `alert` is for when nothing could
 * surprise them: on the floor, or already being clawed at. */
export function makeNerves<T>() {
  const known = new Map<T, { seen: number; hidden: number }>()
  let rest = 0
  return (dt: number, lens: Lens, threats: readonly Threat<T>[], alert = false): Jolt | null => {
    if (dt <= 0) return null
    rest = Math.max(0, rest - dt)
    // A fallen one is forgotten: whatever gets up in its place is new.
    for (const id of known.keys()) if (!threats.some(t => t.id === id)) known.delete(id)
    let jolt: Jolt | null = null
    for (const { id, x, z } of threats) {
      const dx = x - lens.x, dz = z - lens.z, range = Math.hypot(dx, dz) || 1e-4
      const facing = (dx * lens.fx + dz * lens.fz) / range
      let memory = known.get(id)
      if (!memory) known.set(id, memory = { seen: 0, hidden: Infinity })
      if (alert) {
        memory.seen = F.sudden
        memory.hidden = 0
        continue
      }
      if (facing < F.glimpse || range > F.notice) {
        memory.hidden += dt
        if (memory.hidden >= F.forget) memory.seen = 0
        continue
      }
      memory.hidden = 0
      const fresh = memory.seen < F.sudden
      if (fresh && facing > F.stare && range < F.range) {
        memory.seen = F.sudden // one look is enough, jump or no jump
        const strength = Math.min(1, (F.range - range) / (F.range - F.near))
        if (rest <= 0 && strength > (jolt?.strength ?? 0)) {
          jolt = { strength, x: -dx / range, z: -dz / range, side: (dz * lens.fx - dx * lens.fz) / range }
        }
      } else memory.seen += dt
    }
    if (jolt) rest = F.rest
    return jolt
  }
}

/** 0 to 1 and back. Snaps up, then lets go slowly. Flat at both ends, so the
 * picture never pops. */
export function flinch(age: number): number {
  const t = age - F.delay
  if (t <= 0 || t >= F.length) return 0
  const up = Math.min(1, t / F.rise)
  const down = Math.max(0, (t - F.rise) / (F.length - F.rise))
  return up * up * (3 - 2 * up) * (1 - down) ** 3 * (1 + 3 * down)
}

/** Added to the chest camera's own pose. Shoulders up, chest back off it, and
 * the near side of the vest pulled away. The view does not turn. */
export function frightPose({ strength, x, z, side }: Jolt, age: number, reducedMotion: boolean) {
  const amount = (0.35 + 0.65 * strength) * flinch(age) * (reducedMotion ? 0.16 : 1)
  return {
    x: F.back * amount * x,
    y: F.up * amount,
    z: F.back * amount * z,
    pitch: F.pitch * amount,
    // Positive tips the head of the camera to its left, away from the right.
    roll: F.roll * amount * (side < 0 ? -1 : 1) * Math.min(1, 0.4 + Math.abs(side)),
  }
}
