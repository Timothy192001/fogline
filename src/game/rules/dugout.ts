// The HQ dugout (plan Step 24): a deep dugout off the back of the support trench. Plain rules, tested: where
// it is and how high the floor is anywhere in it (the stairs down, then the room).
import { NET } from './trenchnet.ts'

/** Tim: the dugout's shape (m). Stairs go back (+z) from the support trench's back wall, down to the room. */
export const DUGOUT = {
  /** Middle of the stairs (x) and their width. */
  x: -12,
  stairW: 1.4,
  /** Stairs: from the support trench's back wall down to the room. Open to the sky until the doorway. */
  stair: { z0: NET.support.z + NET.half, z1: 44.5, top: NET.floor, bottom: -3.4 },
  /** The doorway (timber frame, door and blanket) where the roofed part starts. */
  doorZ: 42.6,
  /** The room. */
  room: { x0: -16.5, x1: -7.5, z0: 44.5, z1: 50.5, ceil: -1.2 },
  /** Places kept for later steps (x, z on the room floor): the Armourer's Bench (Step 30), a Field Tonic (Step 29). */
  slots: { bench: [-15.6, 49.6] as [number, number], tonic: [-8.2, 45.6] as [number, number] },
  /** What it costs to get in. */
  cost: 1250,
}

const sx0 = () => DUGOUT.x - DUGOUT.stairW / 2
const sx1 = () => DUGOUT.x + DUGOUT.stairW / 2

/** Height of the stairs at z (a smooth slope: the steps are drawn, walking is a ramp). */
export function stairY(z: number): number {
  const s = DUGOUT.stair
  const u = Math.min(1, Math.max(0, (z - s.z0) / (s.z1 - s.z0)))
  return s.top + (s.bottom - s.top) * u
}

/** Floor height in the dugout at (x, z), or null if (x, z) is not in it. */
export function dugoutFloor(x: number, z: number): number | null {
  const s = DUGOUT.stair, r = DUGOUT.room
  if (x >= sx0() && x <= sx1() && z > s.z0 && z <= s.z1) return stairY(z)
  if (x >= r.x0 && x <= r.x1 && z > r.z0 && z <= r.z1) return s.bottom
  return null
}

/** Under the roof (past the doorway): sound is boxed in, the room is drawn. */
export function underRoof(x: number, z: number): boolean {
  return dugoutFloor(x, z) !== null && z > DUGOUT.doorZ
}

/** The open cut of the stairs (a hole in the ground above them), as a box on the ground plan. */
export function stairCut(): { x0: number; x1: number; z0: number; z1: number } {
  return { x0: sx0(), x1: sx1(), z0: DUGOUT.stair.z0, z1: DUGOUT.doorZ }
}
