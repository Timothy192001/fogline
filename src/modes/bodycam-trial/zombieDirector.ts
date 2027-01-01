import { ZOMBIE, sighting, spawnPoint, type Viewer, type Zombie } from './zombieBrain.ts'

// A fallen sprinter may have travelled a body length past its root. Keep
// even a trailing foot on screen until the whole body is behind the lens.
export function hidden(points: Float32Array, v: Viewer) {
  if (!points.length) return false
  for (let i = 0; i < points.length; i += 3) {
    if ((points[i] - v.x) * v.fx + (points[i + 2] - v.z) * v.fz > -0.35) return false
  }
  return true
}

/** The loaded cast is the budget. Give a due first entrance priority over
 * recycling a body, then prefer older bodies further from the wearer. */
export class Director {
  private next = 0
  private readonly random: () => number

  constructor(random: () => number) { this.random = random }

  tick(dt: number, v: Viewer, cast: readonly Zombie[], canClear: (i: number) => boolean) {
    this.next -= dt
    if (this.next > 0) return null
    let waiting = -1, oldest = -1, score = -Infinity, alive = 0
    for (const [i, actor] of cast.entries()) {
      if (actor.mode === 'waiting') {
        if (actor.timer >= 0 && (waiting < 0 || actor.timer > cast[waiting].timer)) waiting = i
      } else if (actor.mode === 'dead') {
        if (actor.timer < ZOMBIE.corpse || !canClear(i)) continue
        const priority = actor.timer + sighting(actor, v).distance * 2
        if (priority > score) { oldest = i; score = priority }
      } else alive++
    }
    const index = waiting >= 0 ? waiting : oldest
    if (index < 0) return null
    const spot = spawnPoint(v, this.random, cast)
    if (!spot) {
      this.next = 0.6
      return null
    }
    // Don't empty the queue into one doorway when the player turns around.
    this.next = (3.5 + 3.5 * this.random()) * (alive ? 1 : 0.5)
    return { index, ...spot }
  }
}
