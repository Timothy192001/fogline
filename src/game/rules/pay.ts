// What everything pays (plan Step 33: the rules core; Pay itself is Step 19). Plain data shared by the game
// (economy.ts) and the simulator.

/** Tim: what everything pays. */
export const PAY = {
  /** A game of Hold the Line starts with this much. */
  start: 500,
  /** A hit that doesn't kill: once per zombie per trigger pull (a shotgun's pellets in one zombie count once). */
  hit: 10,
  /** At most this many hit awards from one trigger pull (a bullet through a line, or a shotgun blast; Step 37). */
  maxHitsPerShot: 3,
  /** Kills, by how. */
  bodyKill: 60,
  limbKill: 50,
  headKill: 100,
  meleeKill: 130,
  explosiveKill: 50,
  /** One sandbag put back on a barricade (capped each round, Step 21). */
  board: 10,
  /** Reviving someone (solo game: nobody to revive). */
  revive: 0,
}

/** Weapons that count as explosive (grenades, mines, the mortar... later steps). */
export const EXPLOSIVE = new Set(['grenade', 'mine', 'mortar', 'explosive'])

/** What a kill pays. */
export function killPay(e: { weapon: string; part: string; head: boolean }): number {
  if (e.weapon === 'melee') return PAY.meleeKill
  if (EXPLOSIVE.has(e.weapon)) return PAY.explosiveKill
  if (e.head || e.part === 'head') return PAY.headKill
  if (e.part === 'torso' || e.part === 'pelvis') return PAY.bodyKill
  return PAY.limbKill
}

/** Hit awards for one trigger pull: once per zombie, at most `PAY.maxHitsPerShot` (Step 37). */
export class ShotPay {
  private seen = new Set<number | string>()
  /** Start a new trigger pull. */
  reset(): void { this.seen.clear() }
  /** Should this hit pay? `target`: which zombie (left out: all count as one). */
  award(target?: number): boolean {
    const k = target ?? 'one'
    if (this.seen.has(k) || this.seen.size >= PAY.maxHitsPerShot) return false
    this.seen.add(k)
    return true
  }
}
