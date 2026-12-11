// Hordes (plan Step 48): plain rules, tested. Zombies come out of the fog in packs of 4-15: a leader and followers
// keeping their places behind it. Followers steer for their place and match the leader's pace; nearer the trench
// they break ranks. A pack whose leader hears something loud pulls nearby packs along.

/** Tim: pack sizes, how far apart they walk, when they break ranks, and how far a loud noise pulls other packs. */
export const PACKS = {
  size: [4, 15] as [number, number],
  /** Spacing between places in the pack (m). */
  spacing: 1.7,
  /** Places per row behind the leader. */
  perRow: 3,
  /** Out of place by more than this (m): hurry (own full pace); close: keep to the leader's pace. */
  catchUp: 2.5,
  /** Followers break ranks this close to the trench's front wall (m). */
  breakAt: 9,
  /** A sound at least this loud (where the leader stands, 0..1) pulls the packs whose leaders are within `pull` m. */
  loud: 0.3,
  pull: 40,
}

/** How many in the next pack: 4-15 by `roll` (0..1), never more than are left to come (all of them if fewer than 4). */
export function packSize(roll: number, left: number): number {
  const [a, b] = PACKS.size
  const n = a + Math.floor(roll * (b - a + 1))
  return Math.max(1, Math.min(left, Math.min(b, n)))
}

/** Follower i's place (i >= 1) behind the leader: [sideways, back] in metres, rows of `perRow`, staggered. */
export function packSlot(i: number): [number, number] {
  const k = i - 1
  const row = Math.floor(k / PACKS.perRow) + 1
  const col = (k % PACKS.perRow) - (PACKS.perRow - 1) / 2
  return [(col + (row % 2 ? 0 : 0.5)) * PACKS.spacing, row * PACKS.spacing]
}

/** The place in the world for a follower: behind a leader at (lx, lz) heading `h` (0 = +z). */
export function slotAt(i: number, lx: number, lz: number, h: number): [number, number] {
  const [side, back] = packSlot(i)
  const fx = Math.sin(h), fz = Math.cos(h) // forward
  return [lx - fx * back + fz * side, lz - fz * back - fx * side]
}

/** A follower's pace (as a share of its own top pace) from how far it is from its place and the leader's pace. */
export function followPace(dist: number, leaderPace: number, myPace: number): number {
  if (dist > PACKS.catchUp || myPace <= 0) return 1
  return Math.max(0.3, Math.min(1, leaderPace / myPace))
}
