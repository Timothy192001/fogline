// One accepted shot's damage result, passed from the zombies module to the
// hooks that answer the same trigger pull after it, without widening the
// registry's onShot(state) contract. No three import, so node can test it.
//
// The zombies module (order 10) decides what a round struck, applies the
// damage, and dispatches SHOT_HIT synchronously from inside its own onShot.
// A later hook (the foley at order 30) has heard it before its own onShot
// runs, takes it there, and so never mistakes a head shot for an arm, or
// misses one this shot has just killed. A miss dispatches nothing. The
// partner's rounds arrive the same way, marked `cover`, outside any onShot.
import type { Leg, Part } from './zombieBrain.ts'

export const SHOT_HIT = 'bodycam:hit'

export interface ShotHit<Entry = unknown, Point = { x: number; y: number; z: number }> {
  /** The zombie's entry in state.zombies. */
  zombie: Entry
  part: Part
  leg?: Leg
  /** Where the round met the body, in world space. It stays put as the body recoils or falls. */
  point: Point
  /** Whether this round killed it. */
  killed: boolean
  /** The flashlight partner's round (COVER_SHOT), not the player's trigger
   * pull. There is no onShot to wait for, so play it as it is heard. */
  cover?: boolean
}

/** Holds the hit heard for this trigger pull until the shot hook takes it.
 * Taking it clears it, so a later miss can never replay an earlier hit. */
export function shotLatch<T>() {
  let pending: T | undefined
  return {
    hear(hit: T) { pending = hit },
    take(): T | undefined {
      const hit = pending
      pending = undefined
      return hit
    },
  }
}
