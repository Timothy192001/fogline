// How far the wearer can push the pistol out before it would go into a wall or
// into whatever has hold of them. Metres, Y up. No three import, so node can
// test it.
import type { Solid } from './hallSolids.ts'

export interface Point { x: number; y: number; z: number }

export const ROOM = {
  /** Further than any stance reaches, so nothing past it matters. */
  look: 0.9,
  /** Half the width of the slide and the hands on it. */
  half: 0.05,
  /** A grabbing zombie leans in this far ahead of its feet. */
  lean: 0.3,
  /** Off the line of the bore by more than this, it is beside the pistol. */
  beside: 0.36,
} as const

/** Clear distance along a unit ray from the lens, up to ROOM.look. */
export function roomAhead(from: Point, way: Point, solids: readonly Solid[], bodies: readonly { x: number; z: number }[]): number {
  let room: number = ROOM.look
  for (const s of solids) {
    let enter = 0, leave = room
    const slab = (at: number, step: number, low: number, high: number) => {
      if (Math.abs(step) < 1e-9) {
        if (at < low || at > high) leave = -1
        return
      }
      const a = (low - at) / step, b = (high - at) / step
      enter = Math.max(enter, Math.min(a, b))
      leave = Math.min(leave, Math.max(a, b))
    }
    slab(from.x, way.x, s.x0 - ROOM.half, s.x1 + ROOM.half)
    slab(from.y, way.y, s.y0, s.y1)
    slab(from.z, way.z, s.z0 - ROOM.half, s.z1 + ROOM.half)
    if (enter <= leave) room = Math.min(room, enter)
  }
  const flat = Math.hypot(way.x, way.z)
  if (flat < 0.3) return room // straight up or down
  for (const b of bodies) {
    const dx = b.x - from.x, dz = b.z - from.z
    const ahead = (dx * way.x + dz * way.z) / flat, off = Math.abs(dx * way.z - dz * way.x) / flat
    if (ahead > 0 && off < ROOM.beside) room = Math.min(room, Math.max(0, ahead - ROOM.lean) / flat)
  }
  return room
}
