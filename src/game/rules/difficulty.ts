// Difficulty (plan Step 87): Quiet Sector, Hot Sector, The Salient, for both modes. Each is a set of multipliers
// that the rules read where the number is made (rounds.ts zombie health and specials, squad.ts squad aim, rot.ts
// Trench Rot speed, supplies.ts and loot.ts supplies), so the game and `npm run sim` follow the same choice.
// Hot Sector is the game as tuned before difficulty existed: every multiplier 1.
// Plain code: no three, no page. Tim: change the table.

export type DifficultyId = 'quiet' | 'hot' | 'salient'
export const DIFFICULTY_IDS: DifficultyId[] = ['quiet', 'hot', 'salient']

export interface DifficultyDef {
  id: DifficultyId
  name: string
  /** One line for the mode screen. */
  line: string
  /** Zombie (and Mudborn) health x this. */
  zombieHealth: number
  /** How many specials a round sends x this (at least one once a kind has started). */
  specials: number
  /** Last Stand: starting supplies, finds and what they hand in for x this. */
  supplies: number
  /** Trench Rot runs this many times as fast (2 = turns in half the time). */
  rot: number
  /** The squad's chance to hit x this (still capped by SQUAD.maxHit). */
  squadAim: number
}

export const DIFFICULTY: Record<DifficultyId, DifficultyDef> = {
  quiet: { id: 'quiet', name: 'Quiet Sector', line: 'Weaker dead, fewer specials, more supplies, a sharper squad. For learning the line.', zombieHealth: 0.75, specials: 0.6, supplies: 1.4, rot: 0.6, squadAim: 1.2 },
  hot: { id: 'hot', name: 'Hot Sector', line: 'The line as it should be: hard, but it can be held.', zombieHealth: 1, specials: 1, supplies: 1, rot: 1, squadAim: 1 },
  salient: { id: 'salient', name: 'The Salient', line: 'Tougher dead, more specials, little to eat, and the Rot works fast.', zombieHealth: 1.35, specials: 1.5, supplies: 0.7, rot: 1.5, squadAim: 0.85 },
}

export const DEFAULT_DIFFICULTY: DifficultyId = 'hot'

let current: DifficultyId = DEFAULT_DIFFICULTY

/** A known id, or the default. */
export function toDifficulty(v: unknown): DifficultyId {
  return typeof v === 'string' && (DIFFICULTY_IDS as string[]).includes(v) ? (v as DifficultyId) : DEFAULT_DIFFICULTY
}

/** Choose the difficulty for the game about to be played (the mode screen, a saved campaign, or the simulator). */
export function setDifficulty(id: unknown): DifficultyId { return (current = toDifficulty(id)) }

/** The difficulty in play. */
export function difficulty(): DifficultyDef { return DIFFICULTY[current] }
