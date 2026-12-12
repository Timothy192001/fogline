// Genre C9 + C10 (pure): searching Ridgeway's buildings and finding people. Each search building has 6-10 containers
// rolled once per save (seeded, no respawn). Searching reuses Fogline's careful / quick times and noise (rules/search.ts).
// Big finds become rucksacks (heavy). Recruits are recruits.ts.
import { SEARCH, type Way } from '../../game/rules/search.ts'
import type { BlockId } from './outposts.ts'
import type { Supply } from './colony.ts'

export type LootId = 'tins' | 'water' | 'bandages' | 'pills' | 'ammo' | 'materials' | 'fuel' | 'parts' | 'radioParts' | 'rifle' | 'shotgun' | 'medkit'

/** Tim: what a container can hold. weight = how often; supply/n = what it adds to the colony's stock. rare ones are weapons or kits. */
export const MODERN_LOOT: Record<LootId, { name: string; weight: number; supply?: Supply; n?: number; rare?: boolean }> = {
  tins: { name: 'food tins', weight: 20, supply: 'food', n: 1 },
  water: { name: 'bottled water', weight: 14, supply: 'food', n: 0.5 },
  bandages: { name: 'bandages', weight: 10, supply: 'medicine', n: 0.5 },
  pills: { name: 'pills', weight: 7, supply: 'medicine', n: 1 },
  ammo: { name: 'a box of rounds', weight: 10, supply: 'ammo', n: 1 },
  materials: { name: 'scrap and boards', weight: 18, supply: 'materials', n: 1 },
  fuel: { name: 'a fuel can', weight: 6, supply: 'fuel', n: 1 },
  parts: { name: 'machine parts', weight: 8 },
  radioParts: { name: 'radio parts', weight: 2, rare: true },
  rifle: { name: 'a rifle', weight: 1.5, rare: true },
  shotgun: { name: 'a shotgun', weight: 1.5, rare: true },
  medkit: { name: 'a medical kit', weight: 2, rare: true, supply: 'medicine', n: 3 },
}
export const LOOT_IDS = Object.keys(MODERN_LOOT) as LootId[]

/** Tim: block loot bias (x weight for a block's own kind) and container counts. */
export const SCAVENGE = {
  containers: [6, 10] as [number, number],
  emptyChance: 0.2,
  bias: {
    grocer: { tins: 3, water: 3 }, pharmacy: { bandages: 3, pills: 3, medkit: 3 }, hardware: { materials: 3, parts: 3, fuel: 2 },
    houses: { tins: 1.5, water: 1.5 }, school: { radioParts: 3, parts: 1.5 }, police: { ammo: 4, rifle: 3, shotgun: 3 },
  } as Record<BlockId, Partial<Record<LootId, number>>>,
  /** A find this big or more (in supply units) is a rucksack: carried home, slows you. */
  rucksackWorth: 5, rucksackSlow: 0.2,
}

export interface Container { id: string; block: BlockId; items: LootId[]; searched: boolean }

function pick(rnd: () => number, w: [LootId, number][]): LootId {
  const total = w.reduce((s, [, x]) => s + x, 0)
  let r = rnd() * total
  for (const [id, x] of w) { r -= x; if (r < 0) return id }
  return w[w.length - 1][0]
}

/** Roll every container in one block (seeded, once per save). */
export function rollBlock(block: BlockId, rnd: () => number): Container[] {
  const [a, b] = SCAVENGE.containers
  const n = a + Math.floor(rnd() * (b - a + 1))
  const bias = SCAVENGE.bias[block]
  const w = LOOT_IDS.map((id): [LootId, number] => [id, MODERN_LOOT[id].weight * (bias[id] ?? 1)])
  const out: Container[] = []
  for (let i = 0; i < n; i++) {
    const items: LootId[] = []
    if (rnd() >= SCAVENGE.emptyChance) { const k = 1 + Math.floor(rnd() * 3); for (let j = 0; j < k; j++) items.push(pick(rnd, w)) }
    out.push({ id: `${block}-${i}`, block, items, searched: false })
  }
  return out
}

/** Search one container: what it gives (multiplied for a night out), its time and noise. A searched container stays empty. */
export function searchContainer(c: Container, way: Way, lootMul = 1): { items: LootId[]; stock: Partial<Record<Supply, number>>; secs: number; noise: [number, number] } {
  const items = c.searched ? [] : c.items
  c.searched = true
  const stock: Partial<Record<Supply, number>> = {}
  for (const id of items) { const l = MODERN_LOOT[id]; if (l.supply) stock[l.supply] = (stock[l.supply] ?? 0) + (l.n ?? 0) * lootMul }
  return { items, stock, secs: SEARCH.time[way], noise: SEARCH.noise[way] }
}

/** Is this haul a rucksack (5+ of one supply)? */
export function rucksackOf(stock: Partial<Record<Supply, number>>): Supply | null {
  for (const [k, v] of Object.entries(stock)) if ((v ?? 0) >= SCAVENGE.rucksackWorth) return k as Supply
  return null
}

/** Save form: only searched flags change, the rolls come back from the seed. */
export function searchedIds(cs: readonly Container[]): string[] { return cs.filter((c) => c.searched).map((c) => c.id) }
export function applySearched(cs: Container[], ids: readonly string[]): void { const s = new Set(ids); for (const c of cs) if (s.has(c.id)) c.searched = true }
