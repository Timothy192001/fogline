// Massive Swarm (a Hold the Line variant on the mode screen): the waves come in their hundreds, from the front, round
// both ends of the line and from behind, faster than one rifle can stop them; the heavy guns are what hold. Plain
// rules with no graphics, for the game (waves.ts, game.ts) and the tests.
import { roundSize } from './rounds.ts'
import { GUNS, type GunDef } from './guns.ts'

/** Tim: the Massive Swarm. Round n brings roundSize(n) x sizeMul + add; this many walk at once per perf tier; one
 *  steps out of the fog every `gap` s; these shares come round the flanks and from behind (the rest from the front).
 *  You start with the guns and Pay of wave `kitWave`, and all four heavy guns stand on the parapet. */
export const MASS_SWARM = {
  sizeMul: 5, add: 30,
  maxAlive: { low: 22, medium: 30, high: 60 },
  gap: 0.12,
  /** Out of the fog closer in than Hold the Line's 70-85 m (m): a swarm is on you in seconds, not a minute. */
  spawnDist: [40, 60] as [number, number],
  flankShare: 0.22, behindShare: 0.14,
  kitWave: 6,
  /** Extra heavy-gun spots (x along the trench) in this mode. */
  extraGuns: [-30.8, 30.8],
}

/** Tim: "pick up like a 50 cal and just mow them down". In Massive Swarm the machine gun you carry is a belt-fed
 *  heavy gun: a 250-round belt, big rounds that go through a file of them (pen 6), slower to carry and to reload. */
export const SWARM_HMG: GunDef = {
  ...GUNS.mg, name: 'Heavy machine gun (.50)', mag: 250, spare: 1000, interval: 0.085,
  damage: { head: 999, torso: 240, limb: 170 }, hipSpread: 2.8, adsSpread: 0.5, kick: 0.02, reload: 5.2, pen: 6,
  mobility: 0.82, noise: [180, 1], moveSpread: 1, fx: { ...GUNS.mg.fx, shake: 0.08, flash: 60, smoke: 0.7 },
}

/** How many come in Massive Swarm round n (never fewer than the round before: the big pushes' extra carries on). */
export function massSize(n: number): number {
  let top = 0
  for (let k = 1; k <= Math.max(1, Math.floor(n)); k++) top = Math.max(top, roundSize(k))
  return Math.round(top * MASS_SWARM.sizeMul + MASS_SWARM.add)
}

/** Grow a round's makeup (the mix of kinds) to `size`, repeating it in order. */
export function massMakeup<K>(base: readonly K[], size: number): K[] {
  if (!base.length) return []
  const out: K[] = []
  for (let i = 0; out.length < size; i++) out.push(base[i % base.length])
  return out
}

/** Where a zombie comes from: 'front', 'flank' (round an end of the line) or 'behind'. */
export function massFrom(roll: number, behindOpen: boolean): 'front' | 'flank' | 'behind' {
  if (roll < MASS_SWARM.flankShare) return 'flank'
  if (behindOpen && roll < MASS_SWARM.flankShare + MASS_SWARM.behindShare) return 'behind'
  return 'front'
}
