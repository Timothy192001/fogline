// Genre C11 (pure): claiming Ridgeway's blocks as outposts, and the Blight Nests that hold some of them.
import type { Supply } from './colony.ts'

export type BlockId = 'grocer' | 'pharmacy' | 'hardware' | 'houses' | 'school' | 'police'
export const BLOCK_IDS: BlockId[] = ['grocer', 'pharmacy', 'hardware', 'houses', 'school', 'police']

/** Tim: outposts. clearSec = no zombie inside this long; cost in materials; yield per day. */
export const OUTPOST = {
  clearSec: 60, cost: 4, noSpawnM: 20, maxBase: 2, perSurvivors: 5,
  yield: {
    grocer: { supply: 'food', n: 1 }, pharmacy: { supply: 'medicine', n: 1 }, hardware: { supply: 'materials', n: 1 },
    police: { supply: 'ammo', n: 1 }, houses: { beds: 2 }, school: { research: 5 },
  } as Record<BlockId, { supply?: Supply; n?: number; beds?: number; research?: number }>,
}

/** Tim: Blight Nests. */
export const NESTS = {
  count: 3, hp: 1500, burstsAt: [0.66, 0.33], burstCall: 6, burstGasM: 5,
  walkersPerNight: 4, hpRisePerKill: 0.15, swarmCutPerKill: 0.1,
}

export interface Nest { block: BlockId; hp: number; max: number; bursts: number; dead: boolean }

export function maxOutposts(survivors: number): number { return OUTPOST.maxBase + Math.floor(survivors / OUTPOST.perSurvivors) }

/** Place the nests in random blocks (never the Holdfast, which is not a block). Seeded. */
export function placeNests(rnd: () => number, count = NESTS.count): Nest[] {
  const pool = [...BLOCK_IDS]
  const out: Nest[] = []
  for (let i = 0; i < count && pool.length; i++) {
    const b = pool.splice(Math.floor(rnd() * pool.length), 1)[0]
    out.push({ block: b, hp: NESTS.hp, max: NESTS.hp, bursts: 0, dead: false })
  }
  return out
}

/** Damage a nest. Returns how many bursts it set off (each: a gas cloud and burstCall walkers), and whether it died. */
export function hurtNest(n: Nest, dmg: number): { bursts: number; died: boolean } {
  if (n.dead || dmg <= 0) return { bursts: 0, died: false }
  n.hp = Math.max(0, n.hp - dmg)
  let bursts = 0
  while (n.bursts < NESTS.burstsAt.length && n.hp <= n.max * NESTS.burstsAt[n.bursts]) { n.bursts++; bursts++ }
  if (n.hp === 0) n.dead = true
  return { bursts, died: n.dead }
}

/** A nest died: the rest grow stronger. */
export function nestKilled(nests: Nest[]): void {
  for (const n of nests) if (!n.dead) { const f = n.hp / n.max; n.max = Math.round(n.max * (1 + NESTS.hpRisePerKill)); n.hp = Math.round(n.max * f) }
}

export function nestsLeft(nests: readonly Nest[]): number { return nests.filter((n) => !n.dead).length }
/** Extra walkers the nests send toward the colony tonight. */
export function nestWalkers(nests: readonly Nest[]): number { return nestsLeft(nests) * NESTS.walkersPerNight }
/** Nightrunners still spawn in the open while any nest lives. */
export function runnersInOpen(nests: readonly Nest[]): boolean { return nestsLeft(nests) > 0 }

export interface ClaimCheck { ok: boolean; why?: string }
/** Can this block be claimed now? */
export function canClaim(block: BlockId, o: { clearFor: number; materials: number; outposts: readonly BlockId[]; survivors: number; nests: readonly Nest[] }): ClaimCheck {
  if (o.outposts.includes(block)) return { ok: false, why: 'already an outpost' }
  if (o.nests.some((n) => n.block === block && !n.dead)) return { ok: false, why: 'a Blight Nest holds this block' }
  if (o.clearFor < OUTPOST.clearSec) return { ok: false, why: `clear it first (${Math.ceil(OUTPOST.clearSec - o.clearFor)} s)` }
  if (o.outposts.length >= maxOutposts(o.survivors)) return { ok: false, why: 'too few people to hold another outpost' }
  if (o.materials < OUTPOST.cost) return { ok: false, why: `needs ${OUTPOST.cost} materials` }
  return { ok: true }
}

/** What all outposts give each day. */
export function outpostYield(outposts: readonly BlockId[]): { stock: Partial<Record<Supply, number>>; beds: number; research: number } {
  const stock: Partial<Record<Supply, number>> = {}
  let beds = 0, research = 0
  for (const b of outposts) {
    const y = OUTPOST.yield[b]
    if (y.supply) stock[y.supply] = (stock[y.supply] ?? 0) + (y.n ?? 0)
    beds += y.beds ?? 0; research += y.research ?? 0
  }
  return { stock, beds, research }
}
