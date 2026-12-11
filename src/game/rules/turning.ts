// Turned squad men (Step 78): a squad man can be bitten when a zombie's blow lands; untreated, he turns into one of
// them where he stands, in the trench. The Aid Post (level `AID.bitesFrom`, with medicine) treats bitten men at dawn.
// Last Stand: on. Hold the Line: only with Settings > "Squad men can turn".
// Plain code: no three, no page.

/** Tim: change these. */
export const TURNING = {
  /** The chance a blow that lands on a squad man is a bite. */
  bite: 0.05,
  /** How long a bitten man takes to turn: Last Stand, this share of a night (he can last into the next night);
   *  Hold the Line, seconds. */
  nightShare: 0.6,
  holdSec: 240,
  /** Medicine a man's treatment at the Aid Post costs. */
  medicine: 2,
}

/** How far along a bite is after `dt` seconds (`p`: 0 bitten .. 1 turned; -1 not bitten). */
export function turnStep(p: number, dt: number, stand: boolean, nightSec: number): number {
  if (p < 0) return p
  const len = stand ? TURNING.nightShare * nightSec : TURNING.holdSec
  return Math.min(1, p + dt / len)
}

/** At dawn: which bitten men the Aid Post treats (in order, while the medicine lasts). Returns their indexes and the
 *  medicine used. */
export function treatBitten(bitten: number[], aidLevel: number, bitesFrom: number, medicine: number): { treated: number[]; used: number } {
  const treated: number[] = []
  let left = medicine
  if (aidLevel >= bitesFrom) for (const i of bitten) { if (left < TURNING.medicine) break; treated.push(i); left -= TURNING.medicine }
  return { treated, used: medicine - left }
}
