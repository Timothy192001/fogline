import { BEAT } from './reloadBody.ts'

interface WatchState {
  weapon: { reloadTime: number; reloadRemaining: number }
  player: { down: boolean }
  dark: boolean
  zombies: readonly { alive: boolean; root: { visible: boolean } }[]
}

const acquire = 12 * Math.PI / 180
const reach = 0.42 // TorchWrist's lateral travel, applied to the whole arc
const fade = reach + Math.atan2(0.855, 7) // centre to inner jamb at a typical approach
const lose = 0.72 // even the soft edge of the cone has swept past the door

function ease(x: number) {
  const t = Math.max(0, Math.min(1, x))
  return t * t * (3 - 2 * t)
}

function quiet({ weapon, player, dark, zombies }: WatchState) {
  return weapon.reloadRemaining > 0 && weapon.reloadRemaining <= weapon.reloadTime &&
    !player.down && !dark && !zombies.some(z => z.alive && z.root.visible)
}

/** Only an accepted reload may start a watch. Passing through the opening
 * later in the sweep, or losing sight of a threat, cannot start one. */
export class ReloadWatch {
  active = false

  begin(state: WatchState, angle: number | undefined) {
    this.active = angle !== undefined && angle >= 0 && angle <= acquire + 1e-12 && quiet(state)
  }

  /** Fraction of the shortest arc from this frame's unmodified patrol pose.
   * An absent angle means the original light or doorway is no longer there. */
  weight(state: WatchState, angle: number | undefined) {
    if (!this.active || angle === undefined || !(angle >= 0 && angle < lose) || !quiet(state)) {
      this.active = false
      return 0
    }
    const { reloadRemaining, reloadTime } = state.weapon
    const t = 1 - reloadRemaining / reloadTime
    const hold = ease(t / BEAT.catch) * ease((1 - t) / (1 - BEAT.slide))
    // At full extension, let the pool drift from centre to the jamb before
    // easing off. A sharp turn can still take the door out of reach.
    if (angle <= reach) return hold
    return hold * reach / angle * ease((lose - angle) / (lose - fade))
  }
}
