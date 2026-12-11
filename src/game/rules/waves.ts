// Wave timing for Hold the Line: plain rules with no graphics, shared by the game (waves.ts), tests and the
// simulator. How many zombies a wave brings, how tough they are and the mix of kinds: rules/rounds.ts (Step 34);
// the names below (waveSize, waveMakeup...) are kept for the code that used them.
export { roundSize as waveSize, tanksIn, roundMakeup as waveMakeup, isBig, healthMul, maxAliveFor, type Kind } from './rounds.ts'

/** Tuning for wave timing (Tim: change these). The makeup numbers moved to ROUNDS (rules/rounds.ts). */
export const WAVES = {
  /** Seconds before wave 1, and the break between waves. */
  firstBreak: 4, breakSec: 14,
  /** Seconds between zombies coming out of the fog [min, max]; on a big push, this. */
  spawnGap: [0.6, 1.2] as [number, number], bigGap: 0.4,
  /** How far out (m from the trench) they appear [min, max]. */
  spawnDist: [70, 85] as [number, number],
  /** At most this many up at once, by the phone's speed (perf tier). */
  maxAlive: { low: 14, medium: 18, high: 24 },
}
