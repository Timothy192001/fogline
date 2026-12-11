// Vaulting (plan Step 13): facing something low (sandbags, the parapet lip, a crate, a low wall up to 1.2 m)
// and pressing jump goes over it, or up onto it when there's no way down on the far side close by.
// Plain code on the walk-collision world (engine/collide.ts), tested in vault.test.ts.
import { floorAt, blocked, STEP, type Walkable } from '../../engine/collide.ts'

/** Tuning (Tim: change these). */
export const VAULT = {
  /** Only things this much higher than your feet... */
  minRise: 0.45,
  /** ...up to this high. */
  maxRise: 1.25,
  /** How far ahead (m) to look for the obstacle. */
  reach: [0.45, 0.7, 0.95],
  /** Past the obstacle's front, look this far for somewhere lower to land. */
  over: 1.6,
  /** Drop (m) below the top that counts as "the far side". */
  drop: 0.3,
  /** Seconds a vault takes; going up onto something (no drop) a little less. */
  time: 0.55,
  /** Body radius for the landing check. */
  radius: 0.3,
}

export interface VaultPlan { x: number; z: number; y: number; top: number; over: boolean }

/** Is there something to vault in front of (x, y, z) facing (fx, fz)? Where would you land? */
export function findVault(w: Walkable, x: number, y: number, z: number, fx: number, fz: number): VaultPlan | null {
  let front = -1, top = 0
  for (const d of VAULT.reach) {
    const h = floorAt(w, x + fx * d, z + fz * d, y + VAULT.maxRise, 0.15)
    const rise = h - y
    if (rise > Math.min(VAULT.minRise, STEP - 0.05) && rise <= VAULT.maxRise) { front = d; top = h; break }
    if (rise > VAULT.maxRise) return null // a wall
  }
  if (front < 0) return null
  // over: the first spot beyond the front that's clearly lower (and clear to stand in)
  for (let d = front + 0.3; d <= front + VAULT.over; d += 0.15) {
    const px = x + fx * d, pz = z + fz * d
    const f = floorAt(w, px, pz, top, VAULT.radius)
    if (f > top + 0.05) return null // it goes up again: a wall behind
    if (f <= top - VAULT.drop) {
      // land a little further in so the body clears the edge
      const lx = x + fx * (d + 0.2), lz = z + fz * (d + 0.2)
      const lf = floorAt(w, lx, lz, top, VAULT.radius)
      if (blocked(w, lx, lz, lf, VAULT.radius)) return null
      return { x: lx, z: lz, y: lf, top, over: true }
    }
  }
  // up onto it: stand on top, just past the front edge
  const ux = x + fx * (front + 0.35), uz = z + fz * (front + 0.35)
  const uf = floorAt(w, ux, uz, top, VAULT.radius)
  if (Math.abs(uf - top) > 0.2 || blocked(w, ux, uz, uf, VAULT.radius)) return null
  return { x: ux, z: uz, y: uf, top, over: false }
}

/** Height over the straight line from start to landing at u = 0..1: up and over the top. */
export function vaultArc(u: number, y0: number, top: number, y1: number): number {
  const clear = top + 0.15
  const base = y0 + (y1 - y0) * u
  // a flat-topped hump, high enough to clear the top through the middle of the move
  const need = Math.max(0, clear - Math.min(y0, y1))
  const k = Math.min(1, Math.sin(Math.PI * Math.max(0, Math.min(1, u))) * 1.4)
  return Math.max(base, Math.min(y0, y1) + need * k)
}
