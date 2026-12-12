// Genre C13 (pure): Holdfast nights. Walkers are faster after 21:00; Nightrunners hunt in the open, see you in a
// cone, call others and raise a Pursuit (levels 1-4 by how many chase). Light cones (floodlights, UV torch) keep
// them out and make them flee. Staying out pays, and dawn gives a rank: Unseen / Seen / Chased.

/** Tim: night numbers. */
export const NIGHT = {
  walkerSpeedMul: 1.15,
  runner: { speed: 7, hp: 400, sightM: 50, sightDeg: 70, callM: 30, fleeSec: 3 },
  /** Pursuit level from how many Nightrunners chase you: 1 at 1+, 2 at 3+, 3 at 6+, 4 at 10+. */
  pursuitAt: [1, 3, 6, 10],
  /** Seconds a Pursuit lasts with nobody chasing before it drops a level. */
  pursuitCoolSec: 10,
  outXpMul: 2,
  outLootMul: 1.5,
}

/** Is a point inside a sight or light cone? `yaw`: radians the cone faces (0 = +z), `deg`: full cone angle. */
export function inCone(from: { x: number; z: number }, yaw: number, rangeM: number, deg: number, p: { x: number; z: number }): boolean {
  const dx = p.x - from.x, dz = p.z - from.z
  const d = Math.hypot(dx, dz)
  if (d > rangeM) return false
  if (d < 1e-6) return true
  const fx = Math.sin(yaw), fz = Math.cos(yaw)
  const cos = (dx * fx + dz * fz) / d
  return cos >= Math.cos(((deg / 2) * Math.PI) / 180)
}

/** Does a Nightrunner see the player? (sight cone; the player's own light makes no difference here.) */
export function runnerSees(r: { x: number; z: number; yaw: number }, p: { x: number; z: number }): boolean {
  return inCone(r, r.yaw, NIGHT.runner.sightM, NIGHT.runner.sightDeg, p)
}

export interface Light { x: number; z: number; yaw: number; rangeM: number; deg: number; on: boolean }
/** Light-cone rule: a Nightrunner will not step into a lit cone; if it is in one, it flees for fleeSec. */
export function lit(lights: readonly Light[], p: { x: number; z: number }): boolean {
  for (const l of lights) if (l.on && inCone(l, l.yaw, l.rangeM, l.deg, p)) return true
  return false
}

/** Pursuit level 0-4 from the number chasing. */
export function pursuitLevel(chasing: number): number {
  let lv = 0
  NIGHT.pursuitAt.forEach((n, i) => { if (chasing >= n) lv = i + 1 })
  return lv
}

/** A pursuit that holds its level a while after the chasers lose you. */
export class Pursuit {
  level = 0
  private cool = 0
  /** Highest level this night (for the dawn rank). */
  peak = 0
  seen = false
  update(dt: number, chasing: number, seenNow: boolean): number {
    if (seenNow) this.seen = true
    const lv = pursuitLevel(chasing)
    if (lv >= this.level) { this.level = lv; this.cool = 0 }
    else { this.cool += dt; if (this.cool >= NIGHT.pursuitCoolSec) { this.level--; this.cool = 0 } }
    this.peak = Math.max(this.peak, this.level)
    return this.level
  }
  /** Callers (other Nightrunners within callM) that join when a runner sees you. */
  static called(seer: { x: number; z: number }, others: readonly { x: number; z: number }[]): number {
    let n = 0
    for (const o of others) if (Math.hypot(o.x - seer.x, o.z - seer.z) <= NIGHT.runner.callM) n++
    return n
  }
}

export type DawnRank = 'Unseen' | 'Seen' | 'Chased'
/** The dawn rank for a night spent out. */
export function dawnRank(p: { seen: boolean; peak: number }): DawnRank { return p.peak > 0 ? 'Chased' : p.seen ? 'Seen' : 'Unseen' }

/** Rewards for being out at night: standing xp and loot multipliers. */
export function outsideMul(night: boolean, inside: boolean): { xp: number; loot: number } {
  return night && !inside ? { xp: NIGHT.outXpMul, loot: NIGHT.outLootMul } : { xp: 1, loot: 1 }
}
export function walkerSpeedMul(night: boolean): number { return night ? NIGHT.walkerSpeedMul : 1 }
