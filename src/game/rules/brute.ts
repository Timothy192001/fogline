// The Brute (plan Step 54): plain rules, tested. From round 10 the tank comes armoured: a trench helmet, a steel chest
// plate and two shoulder plates, each with its own health; a hit on a covered part strikes the steel instead, and a
// piece shot through falls off with a clang. It roars, then charges in a straight line: the charge knocks you down
// and breaks a barricade in one hit; sidestep it and it runs into the wall and stands dazed.

export type ArmourId = 'helmet' | 'chest' | 'pauldron_l' | 'pauldron_r'

/** Tim: the Brute's numbers. Health, metres, seconds, m/s. */
export const BRUTE = {
  /** Each armour piece: its health and the body part it covers. */
  armour: {
    helmet: { hp: 80, part: 'head' },
    chest: { hp: 170, part: 'torso' },
    pauldron_l: { hp: 60, part: 'upperarm_l' },
    pauldron_r: { hp: 60, part: 'upperarm_r' },
  } as Record<ArmourId, { hp: number; part: string }>,
  /** The charge: it starts when its target is between `from` m [near, far] and in the clear; roars for `roar` s, runs
   *  at `speed` for up to `range` m; a hit does `damage` and knocks the player down for `knock` s; then `cool` s
   *  before the next. Runs into a wall: dazed for `daze` s. */
  charge: { from: [3.5, 14] as [number, number], roar: 1.0, speed: 7.5, range: 16, damage: 28, knock: 1.3, cool: 7, daze: 2 },
}

export const ARMOUR_IDS = Object.keys(BRUTE.armour) as ArmourId[]

/** Which armour piece (still on) covers `part`, if any. `left`: health left per piece (0 = gone). */
export function coverOf(left: Partial<Record<ArmourId, number>>, part: string): ArmourId | null {
  for (const id of ARMOUR_IDS) if (BRUTE.armour[id].part === part && (left[id] ?? 0) > 0) return id
  return null
}

/** A hit of `amount` on a piece with `hp` left: health left, and whether it fell off. */
export function hitArmour(hp: number, amount: number): { left: number; off: boolean } {
  const left = Math.max(0, hp - amount)
  return { left, off: left <= 0 }
}

/** Should it start a charge at a target `d` m away (cool-down `cool` s left, `clear`: nothing in the way)? */
export function startCharge(d: number, cool: number, clear: boolean): boolean {
  const [a, b] = BRUTE.charge.from
  return cool <= 0 && clear && d >= a && d <= b
}
