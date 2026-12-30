import type { View } from './hud.ts'

/** `fill` is a whole body's share of the picture, on its fuller axis. Past
 * the first figure the lock starts to leave the legs, and by the second it
 * holds only the head and shoulders. Margins are CSS pixels. */
export const CLOSE_LOCK = { from: 0.76, full: 1, margin: 0.03, least: 8, label: 14 } as const

/** 0 takes in the whole body, 1 only what an arm's length leaves in shot. */
export function closeness(view: View, depth: number, scale: number): number {
  const fill = Math.max(1.68 * view.focalY, 0.72 * view.focalX) * scale / (2 * depth)
  const t = Math.min(1, Math.max(0, (fill - CLOSE_LOCK.from) / (CLOSE_LOCK.full - CLOSE_LOCK.from)))
  return t * t * (3 - 2 * t)
}
