// How the green box finds someone. The camera has to see a subject for a
// moment, then loose corners step in on it, and only then does it lock.
// Seconds and CSS pixels. No three import, so node can test it.
export const LOCK_ON = {
  confirm: 0.07, // in sight this long before anything is drawn
  rate: 15, // detections a second. The corners move once for each.
  steps: 4, // detections from the first corners to the lock
  grace: 0.25, // out of sight for less than this and the lock is kept
  spread: 0.55, // how far out the corners start, as a share of the box
}

/** `spread` is 1 for the first loose corners and 0 once locked. Null while
 * there is nothing to draw yet. */
export type Hold = { locked: boolean; spread: number } | null

export function holdAt(seen: number, config = LOCK_ON): Hold {
  if (seen < config.confirm) return null
  // A hair over, so a frame landing exactly on a detection counts as after it.
  const step = Math.floor((seen - config.confirm) * config.rate + 1e-6)
  if (step >= config.steps) return { locked: true, spread: 0 }
  return { locked: false, spread: (1 - step / config.steps) ** 2 }
}

/** Follows one subject at a time. Step it once a frame with whoever is in the
 * box, or null while the box is off. */
export function makeLockOn<T>(config = LOCK_ON) {
  let subject: T | null = null
  let seen = 0, missing = 0
  return (now: T | null, dt: number): Hold => {
    if (now === null) {
      missing += dt
      if (missing > config.grace) subject = null
      return null
    }
    // Coming back from behind a door frame carries on where it left off.
    if (now === subject) seen += missing > 0 ? 0 : dt
    else seen = 0
    subject = now
    missing = 0
    return holdAt(seen, config)
  }
}

interface Box { left: number; top: number; width: number; height: number }
export interface Sighting<T> { id: T; alive: boolean; /** Chest on screen, or null when it isn't. */ at: { x: number; y: number } | null }

/** Who the box is on. It never says, so go by whose chest is inside it. Two
 * bodies crossing in one box don't count as a change of subject. */
export function subjectOf<T>(box: Box, bodies: readonly Sighting<T>[], last: T | null): T | null {
  let best: T | null = null, nearest = Infinity
  for (const { id, alive, at } of bodies) {
    if (!alive || !at) continue
    const x = (at.x - box.left) / box.width, y = (at.y - box.top) / box.height
    if (x < 0 || x > 1 || y < 0 || y > 1) continue
    if (id === last) return id
    const off = Math.hypot(x - 0.5, y - 0.5)
    if (off < nearest) {
      nearest = off
      best = id
    }
  }
  // Nobody fits, as when smoothing trails a lunge or a body goes down.
  return best ?? last
}

/** How far outside the box the corners stand, and how long their arms are. */
export function corners(width: number, height: number, spread: number, config = LOCK_ON) {
  const size = Math.min(220, Math.max(44, Math.min(width, height)))
  return { out: config.spread * spread * size, arm: Math.max(6, 0.2 * size) }
}
