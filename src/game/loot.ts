// Loot tables (plan Step 60): what each kind of place holds, by rarity. Later nights tip the odds toward the rarer
// things, and late at night a special may be guarding the better places. Plain code: no three, no page; tested.
import { ITEMS, type ItemId } from './inventory.ts'

export type Rarity = 'common' | 'uncommon' | 'rare' | 'veryRare'
export type Table = 'trenchCrate' | 'officerDugout' | 'deadSoldier' | 'farmCupboard' | 'crashedPlane' | 'artillery'
/** A find: an item (with how many), or a gun laid on the ground (`gun:<id>`). */
export type LootId = ItemId | `gun:${string}`

export interface Entry { id: LootId; n: [number, number]; w: number }

export const RARITIES: Rarity[] = ['common', 'uncommon', 'rare', 'veryRare']

/** Tim: change these. */
export const LOOT = {
  /** How likely each rarity is on night 1, and on the last night (in between: straight line). */
  odds: {
    first: { common: 0.7, uncommon: 0.25, rare: 0.045, veryRare: 0.005 },
    last: { common: 0.5, uncommon: 0.33, rare: 0.14, veryRare: 0.03 },
  } as Record<'first' | 'last', Record<Rarity, number>>,
  lastNight: 14,
  /** How many finds a search turns up [min, max], by table. */
  finds: { trenchCrate: [1, 3], officerDugout: [1, 3], deadSoldier: [1, 2], farmCupboard: [1, 2], crashedPlane: [2, 4], artillery: [2, 4] } as Record<Table, [number, number]>,
  /** Late nights: a special guards the places out in the field. From this night, with this chance per search. */
  guard: { from: 5, chance: 0.12, perNight: 0.02, max: 0.35, kinds: ['stalker', 'howler', 'gasbag'] as string[] },
  tables: {
    trenchCrate: {
      common: [{ id: 'rifleRounds', n: [10, 30], w: 5 }, { id: 'sack', n: [1, 4], w: 3 }, { id: 'ration', n: [1, 2], w: 3 }, { id: 'timber', n: [1, 2], w: 2 }, { id: 'pistolRounds', n: [6, 18], w: 2 }],
      uncommon: [{ id: 'bandage', n: [1, 3], w: 3 }, { id: 'wire', n: [1, 2], w: 2 }, { id: 'shells', n: [4, 10], w: 2 }, { id: 'casings', n: [10, 40], w: 2 }, { id: 'cleaningKit', n: [1, 1], w: 1 }],
      rare: [{ id: 'explosive', n: [1, 1], w: 2 }, { id: 'repairKit', n: [1, 1], w: 2 }, { id: 'haversack', n: [1, 1], w: 1 }, { id: 'gun:smg', n: [1, 1], w: 1 }],
      veryRare: [{ id: 'gun:scoped', n: [1, 1], w: 1 }, { id: 'largePack', n: [1, 1], w: 1 }],
    },
    officerDugout: {
      common: [{ id: 'bandage', n: [1, 3], w: 4 }, { id: 'water', n: [1, 1], w: 3 }, { id: 'ration', n: [1, 2], w: 3 }, { id: 'pistolRounds', n: [6, 18], w: 2 }],
      uncommon: [{ id: 'medicine', n: [1, 2], w: 3 }, { id: 'rum', n: [1, 2], w: 3 }, { id: 'manual', n: [1, 1], w: 2 }, { id: 'timer', n: [1, 1], w: 1 }],
      rare: [{ id: 'serum', n: [1, 1], w: 1 }, { id: 'gun:semi', n: [1, 1], w: 2 }, { id: 'splint', n: [1, 2], w: 2 }],
      veryRare: [{ id: 'dispatch', n: [1, 1], w: 1 }, { id: 'serum', n: [2, 2], w: 1 }],
    },
    deadSoldier: {
      common: [{ id: 'ration', n: [1, 2], w: 4 }, { id: 'rifleRounds', n: [5, 15], w: 4 }, { id: 'cloth', n: [1, 3], w: 3 }, { id: 'water', n: [1, 1], w: 2 }],
      uncommon: [{ id: 'bandage', n: [1, 2], w: 3 }, { id: 'rum', n: [1, 1], w: 2 }, { id: 'pistolRounds', n: [6, 12], w: 2 }, { id: 'manual', n: [1, 1], w: 1 }],
      rare: [{ id: 'haversack', n: [1, 1], w: 2 }, { id: 'medicine', n: [1, 1], w: 2 }, { id: 'gun:shotgun', n: [1, 1], w: 1 }],
      veryRare: [{ id: 'largePack', n: [1, 1], w: 1 }, { id: 'dispatch', n: [1, 1], w: 1 }],
    },
    farmCupboard: {
      common: [{ id: 'bottle', n: [1, 2], w: 4 }, { id: 'cloth', n: [1, 3], w: 4 }, { id: 'rag', n: [1, 2], w: 3 }, { id: 'ration', n: [1, 1], w: 2 }],
      uncommon: [{ id: 'petrol', n: [1, 1], w: 3 }, { id: 'water', n: [1, 2], w: 2 }, { id: 'lead', n: [1, 2], w: 2 }, { id: 'scrap', n: [1, 2], w: 2 }],
      rare: [{ id: 'powder', n: [1, 2], w: 2 }, { id: 'medicine', n: [1, 1], w: 2 }, { id: 'rum', n: [2, 3], w: 1 }],
      veryRare: [{ id: 'gun:semi', n: [1, 1], w: 1 }, { id: 'largePack', n: [1, 1], w: 1 }],
    },
    crashedPlane: {
      common: [{ id: 'scrap', n: [1, 3], w: 4 }, { id: 'petrol', n: [1, 2], w: 3 }, { id: 'wire', n: [1, 2], w: 2 }],
      uncommon: [{ id: 'timer', n: [1, 1], w: 2 }, { id: 'pistolRounds', n: [12, 24], w: 2 }, { id: 'medicine', n: [1, 1], w: 2 }],
      rare: [{ id: 'dispatch', n: [1, 1], w: 2 }, { id: 'gun:mg', n: [1, 1], w: 1 }, { id: 'repairKit', n: [1, 2], w: 2 }],
      veryRare: [{ id: 'gun:scoped', n: [1, 1], w: 1 }],
    },
    artillery: {
      common: [{ id: 'explosive', n: [1, 1], w: 3 }, { id: 'powder', n: [1, 3], w: 3 }, { id: 'casings', n: [20, 60], w: 3 }, { id: 'timber', n: [1, 3], w: 2 }],
      uncommon: [{ id: 'timer', n: [1, 2], w: 2 }, { id: 'lead', n: [2, 4], w: 2 }, { id: 'sandbag', n: [1, 2], w: 2 }],
      rare: [{ id: 'demoCharge', n: [1, 1], w: 2 }, { id: 'repairKit', n: [1, 1], w: 1 }],
      veryRare: [{ id: 'gun:flamer', n: [1, 1], w: 1 }],
    },
  } as Record<Table, Record<Rarity, Entry[]>>,
}

/** Which table a searched place uses. */
export function tableFor(place: string): Table {
  return place === 'shelf' ? 'officerDugout' : place === 'pack' ? 'deadSoldier' : place === 'cupboard' ? 'farmCupboard' : place === 'plane' ? 'crashedPlane' : place === 'artillery' ? 'artillery' : place === 'post' ? 'officerDugout' : 'trenchCrate'
}

/** The rarity odds on night n. */
export function oddsFor(night: number): Record<Rarity, number> {
  const k = Math.min(1, Math.max(0, (night - 1) / Math.max(1, LOOT.lastNight - 1)))
  const o = {} as Record<Rarity, number>
  for (const r of RARITIES) o[r] = LOOT.odds.first[r] + (LOOT.odds.last[r] - LOOT.odds.first[r]) * k
  return o
}

function pickRarity(night: number, roll: number): Rarity {
  const o = oddsFor(night)
  let total = 0
  for (const r of RARITIES) total += o[r]
  let x = roll * total
  for (const r of RARITIES) { x -= o[r]; if (x < 0) return r }
  return 'common'
}

/** One search of `table` on night `night`: the finds, same things added together. */
export function rollLoot(table: Table, night: number, rnd: () => number = Math.random): { id: LootId; n: number; rarity: Rarity }[] {
  const [a, b] = LOOT.finds[table]
  const k = a + Math.floor(rnd() * (b - a + 1))
  const out: { id: LootId; n: number; rarity: Rarity }[] = []
  for (let i = 0; i < k; i++) {
    let rarity = pickRarity(night, rnd())
    // a table without that rarity falls back toward common
    while (!LOOT.tables[table][rarity]?.length) rarity = RARITIES[RARITIES.indexOf(rarity) - 1]
    const list = LOOT.tables[table][rarity]
    let total = 0
    for (const e of list) total += e.w
    let x = rnd() * total, e = list[list.length - 1]
    for (const q of list) { x -= q.w; if (x < 0) { e = q; break } }
    const n = e.n[0] + Math.floor(rnd() * (e.n[1] - e.n[0] + 1))
    const have = out.find((o) => o.id === e.id)
    if (have) { if (!e.id.startsWith('gun:')) have.n += n } // one of each gun at most
    else out.push({ id: e.id, n, rarity })
  }
  return out
}

/** Late nights (60.2): a special guards places out in the field; which one, or null. */
export function guardFor(night: number, area: string, roll: number, pick: number): string | null {
  const G = LOOT.guard
  if (night < G.from || (area !== 'field' && area !== 'ruin' && area !== 'raid')) return null
  const chance = Math.min(G.max, G.chance + G.perNight * (night - G.from))
  return roll < chance ? G.kinds[Math.floor(pick * G.kinds.length) % G.kinds.length] : null
}

/** Is this a real item or a gun the game knows (for tests: the game passes its gun ids)? */
export function isReal(id: LootId, guns: readonly string[]): boolean {
  return id.startsWith('gun:') ? guns.includes(id.slice(4)) : id in ITEMS
}
