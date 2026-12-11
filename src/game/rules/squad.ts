// The squad's numbers (plan Step 33: the rules core): how often the 24 riflemen fire, how well they shoot, what
// a hit does, and how they come to get you up. Plain data shared by the game (squad.ts) and the simulator.
import { difficulty } from './difficulty.ts'

/** How good the AI riflemen are (difficulty). They should thin a wave, not stop it: the player has to matter.
 *  Tested with an idle player: the line falls around wave 4-5 on its own. */
export const SQUAD = {
  /** How many men, and how far (m) they'll shoot. */
  men: 24, range: 38,
  /** seconds between shots (bolt, re-aim, settle) */
  interval: [6, 11] as [number, number],
  /** rounds in the rifle, and seconds to reload it */
  mag: 10, reload: 3.4,
  /** hit chance = (aim - metres / 100) * skill, capped at maxHit (crawlers are harder: x crawler) */
  aim: 0.45,
  maxHit: 0.6,
  minHit: 0.08,
  crawler: 0.6,
  /** each man's skill is somewhere in this range */
  skill: [0.75, 1.25] as [number, number],
  /** share of hits that are head shots (instant kill) */
  head: 0.06,
  /** damage of a body hit (a shambler has 150), and of a limb hit */
  body: 80,
  limb: 60,
  /** a man's health */
  hp: 100,
}

export const REVIVE = {
  /** How far along the line (m) a man will come from. */
  range: 70,
  /** Run speed (m/s). */
  speed: 4.2,
  /** He stops this close and kneels. */
  reach: 0.9,
  /** Seconds to get you back on your feet. */
  time: 4,
}

/** A man's chance to hit at `d` m. */
export function squadHitChance(d: number, skill: number, crawling: boolean): number {
  return Math.min(SQUAD.maxHit, Math.max(SQUAD.minHit, (SQUAD.aim - d / 100) * skill * (crawling ? SQUAD.crawler : 1) * difficulty().squadAim))
}

/** Where a hit lands for a 0..1 roll: head (kills), torso, pelvis, or a limb. */
export function squadHitPart(r: number): 'head' | 'torso' | 'pelvis' | 'limb' {
  return r < SQUAD.head ? 'head' : r < 0.65 ? 'torso' : r < 0.75 ? 'pelvis' : 'limb'
}

/** Damage of a hit on that part. */
export function squadDamage(part: 'head' | 'torso' | 'pelvis' | 'limb'): number {
  return part === 'head' ? 999 : part === 'limb' ? SQUAD.limb : SQUAD.body
}
