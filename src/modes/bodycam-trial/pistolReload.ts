import type { BodycamState } from './registry.ts'

export const EMPTY_RELOAD_SECONDS = 1.25

// In both reloads the fresh magazine seats about 0.69 s in (55% dry, 70% tactical).
// With a round chambered the support hand goes straight back to the grip.
const TACTICAL_RELOAD_SECONDS = 0.98

export function startPistolReload(w: BodycamState['weapon']): boolean {
  if (w.reloadRemaining > 0 || w.ammo === w.capacity) return false
  // Set the duration once so the hands, sound and camera read the same progress.
  w.reloadTime = w.ammo === 0 ? EMPTY_RELOAD_SECONDS : TACTICAL_RELOAD_SECONDS
  w.reloadRemaining = w.reloadTime
  return true
}
