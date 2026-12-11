// What everything pays (plan Step 33: the rules core; Pay itself is Step 19). Plain data shared by the game
// (economy.ts) and the simulator.

/** Tim: what everything pays. */
export const PAY = {
  /** A game of Hold the Line starts with this much. */
  start: 500,
  /** A hit that doesn't kill (once per trigger pull: a shotgun's pellets count once). */
  hit: 10,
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
