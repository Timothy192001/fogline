// Graphics quality tiers in the game's own systems (plan Step 97, performance pass). The engine's part (resolution,
// shadows) is in engine/perf.ts (PIXEL_RATIO); the fog wall's puffs in rules/foglight.ts; gore and impacts scale
// themselves. Low is for a weak phone: simpler bodies sooner, far ones animated less often, half the fire sprites,
// and fewer zombies up at once (game.ts keeps horde.maxAlive on WAVES.maxAlive for the tier, also when Auto changes it).
// Plain code: no three, no page (quality.test.ts).

export type Tier = 'low' | 'medium' | 'high'

/** Tim: change these. Distances are metres from the camera. */
export const QUALITY = {
  /** Zombies: the full model within [0] m, the simplest past [1] m (the simplified one between). Before Step 97 every
   *  tier used 7 / 24: Medium came down to fit the phone budget in a round-20 crowd. */
  zombieDetail: { low: [4, 14], medium: [5, 16], high: [7, 24] } as Record<Tier, [number, number]>,
  /** At most this many zombies drawn with the full model at once (the nearest; the rest within reach get the
   *  simplified one). A crowd at the parapet was 25k triangles a body. */
  zombieHigh: { low: 1, medium: 2, high: 6 } as Record<Tier, number>,
  /** The squad: the same. */
  squadDetail: { low: [2.5, 10], medium: [3, 14], high: [3.5, 14] } as Record<Tier, [number, number]>,
  /** Past [0] m a zombie is animated only every [1]th frame (with the time saved up). */
  zombieAnim: { low: [28, 4], medium: [45, 3], high: [45, 3] } as Record<Tier, [number, number]>,
  /** The same for the squad. */
  squadAnim: { low: [20, 4], medium: [35, 3], high: [35, 3] } as Record<Tier, [number, number]>,
  /** While the Mudborn is up, this many fewer zombies at once (it draws like several of them: 32k triangles near,
   *  21 draws; its round's own wave is half size anyway, rules/mudborn.ts bossMakeup). */
  bossCrowd: 6,
  /** Severed limbs and heads lying about at once (gore.ts; the oldest is reused). */
  limbPieces: { low: 3, medium: 6, high: 10 } as Record<Tier, number>,
  /** Share of the fire, smoke and flame sprites drawn (burning shell holes, the flamethrower and burning zombies). */
  sprites: { low: 0.5, medium: 1, high: 1 } as Record<Tier, number>,
}

/** Animate this frame? `frame` counts up by one a frame (each body its own count, so they don't all skip together). */
export function animNow(kind: 'zombie' | 'squad', tier: Tier, dist: number, frame: number): boolean {
  const [from, every] = (kind === 'zombie' ? QUALITY.zombieAnim : QUALITY.squadAnim)[tier]
  return dist <= from || frame % every === 0
}

/** Draw the i-th sprite of a pool on this tier? Keeps an even spread (every other one at 0.5). */
export function spriteKept(tier: Tier, i: number): boolean {
  const s = QUALITY.sprites[tier]
  return Math.floor((i + 1) * s) > Math.floor(i * s)
}

/** Which bodies may have the full model: the `n` nearest of those within `near` m (`dists`: each one's distance to
 *  the camera). One that has it now (`had`) keeps it against a newcomer up to 15% nearer, so two at about the same
 *  distance don't swap models every frame. */
export function pickHigh(dists: number[], had: boolean[], n: number, near: number): boolean[] {
  const out = dists.map(() => false)
  const score = (i: number) => dists[i]! * (had[i] ? 0.85 : 1)
  const cand = dists.map((_, i) => i).filter((i) => dists[i]! < near * 1.08).sort((a, b) => score(a) - score(b))
  for (const i of cand.slice(0, Math.max(0, n))) out[i] = true
  return out
}
