// Which usable thing you mean (plan Step 16): of everything in reach, the one most in front of where you look
// (nearer wins a near tie). Plain code, tested.

export interface Cand { x: number; z: number; ok: boolean }

/** Index of the chosen candidate, or -1. (fx, fz): where you look, flat. */
export function pickUsable(list: Cand[], px: number, pz: number, fx: number, fz: number): number {
  let best = -1, bestScore = -Infinity
  for (let i = 0; i < list.length; i++) {
    const c = list[i]
    if (!c.ok) continue
    const dx = c.x - px, dz = c.z - pz
    const d = Math.hypot(dx, dz)
    const facing = d < 0.25 ? 1 : (dx * fx + dz * fz) / d
    const score = facing - d * 0.05
    if (score > bestScore) { bestScore = score; best = i }
  }
  return best
}

/** Hold-to-use progress: returns the new progress (0..1) and whether it just completed. */
export function holdStep(progress: number, held: boolean, holdSec: number, dt: number): { progress: number; done: boolean } {
  if (holdSec <= 0) return { progress: 0, done: held }
  if (!held) return { progress: 0, done: false }
  const p = progress + dt / holdSec
  return p >= 1 - 1e-9 ? { progress: 0, done: true } : { progress: p, done: false }
}
