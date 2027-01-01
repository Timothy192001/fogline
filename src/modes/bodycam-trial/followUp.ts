// Accept a single follow-up tap in the final 40 ms of the 150 ms cycle.
// The game clock still determines when the pistol is ready. A wall-clock
// limit keeps a stalled frame or suspended tab from firing a stale shot.
const WINDOW = 0.04
const MAX_AGE_MS = 90

interface State {
  player: { down: boolean }
  weapon: { ammo: number; cooldown: number; reloadRemaining: number }
}

export function makeFollowUp({ player, weapon }: State, now = () => performance.now()) {
  let pendingUntil: number | undefined
  const blocked = () => player.down || weapon.reloadRemaining > 0 || weapon.ammo <= 0
  const clear = () => { pendingUntil = undefined }

  function queue() {
    if (!blocked() && weapon.cooldown > 0 && weapon.cooldown <= WINDOW) {
      pendingUntil = now() + MAX_AGE_MS
    }
  }

  function take() {
    if (pendingUntil === undefined) return false
    if (blocked() || now() > pendingUntil) {
      clear()
      return false
    }
    if (weapon.cooldown > 0) return false
    clear()
    return true
  }

  return { queue, take, clear }
}
