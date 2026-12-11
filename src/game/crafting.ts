// Crafting (plan Step 62): recipes that turn what you carry into something useful. Simple ones can be made
// anywhere; some need a facility (Workshop, Aid Post, Field Kitchen, built in Steps 64-67) at a level.
// The list puts what you can make now first. Plain code: no three, no page, so it can be tested.
import { ITEMS, type ItemId } from './inventory.ts'

export type Facility = 'workshop' | 'aidPost' | 'kitchen'

export interface Recipe {
  /** What it makes, and how many. */
  makes: ItemId
  n: number
  /** What it uses up. */
  needs: [ItemId, number][]
  /** The facility it needs (and at what level), or none: made anywhere. */
  at: Facility | null
  level: number
  /** One line, shown under the name. */
  note: string
}

export type RecipeId =
  | 'bandage' | 'rag' | 'splint' | 'petrolBomb' | 'demoCharge' | 'sandbag' | 'wireCoil'
  | 'repairKit' | 'cleaningKit' | 'rifleRounds' | 'serum' | 'water'

/** Every recipe. Tim: change these. */
export const RECIPES: Record<RecipeId, Recipe> = {
  bandage: { makes: 'bandage', n: 1, needs: [['cloth', 2]], at: null, level: 1, note: 'Tear clean cloth into strips' },
  rag: { makes: 'rag', n: 2, needs: [['cloth', 1]], at: null, level: 1, note: 'Rags for wicks and cleaning' },
  splint: { makes: 'splint', n: 1, needs: [['timber', 1], ['cloth', 1]], at: 'aidPost', level: 1, note: 'Timber strips bound with cloth' },
  petrolBomb: { makes: 'petrolBomb', n: 1, needs: [['bottle', 1], ['petrol', 1], ['rag', 1]], at: null, level: 1, note: 'Fill the bottle, stuff in the rag' },
  demoCharge: { makes: 'demoCharge', n: 1, needs: [['explosive', 2], ['timer', 1]], at: 'workshop', level: 1, note: 'For blowing a nest' },
  sandbag: { makes: 'sandbag', n: 1, needs: [['sack', 1]], at: null, level: 1, note: 'Fill a sack from the trench floor' },
  wireCoil: { makes: 'wireCoil', n: 1, needs: [['wire', 2]], at: null, level: 1, note: 'Twist wire into a coil for the belts' },
  repairKit: { makes: 'repairKit', n: 1, needs: [['scrap', 2], ['cloth', 1]], at: 'workshop', level: 1, note: 'Files, pins and patches' },
  cleaningKit: { makes: 'cleaningKit', n: 1, needs: [['rag', 2], ['petrol', 1]], at: null, level: 1, note: 'Pull-through, rags and a little petrol' },
  rifleRounds: { makes: 'rifleRounds', n: 10, needs: [['casings', 10], ['powder', 1], ['lead', 1]], at: 'workshop', level: 1, note: 'Reload spent brass' },
  serum: { makes: 'serum', n: 1, needs: [['sample', 1], ['medicine', 1]], at: 'aidPost', level: 2, note: 'Cures Trench Rot' },
  water: { makes: 'water', n: 1, needs: [['bottle', 1]], at: 'kitchen', level: 1, note: 'Boil trench water on the stove' },
}

export const RECIPE_IDS = Object.keys(RECIPES) as RecipeId[]

/** Tim: change these. */
export const CRAFTING = {
  /** How each facility is named on screen. */
  names: { workshop: 'Workshop', aidPost: 'Aid Post', kitchen: 'Field Kitchen' } as Record<Facility, string>,
}

/** Facilities the section has, with their levels (0 or missing = not built). */
export type Facilities = Partial<Record<Facility, number>>

/** Something that can be counted and changed (the Inventory class fits). */
export interface Stock {
  count(id: ItemId): number
  add(id: ItemId, n: number): number
  remove(id: ItemId, n: number): number
}

/** Why a recipe can't be made now: the facility it needs, or the items missing. Empty when it can. */
export function lacks(r: Recipe, have: Stock, fac: Facilities): { facility: string; items: [ItemId, number][] } {
  const facility = r.at && (fac[r.at] ?? 0) < r.level ? `${CRAFTING.names[r.at]}${r.level > 1 ? ` level ${r.level}` : ''}` : ''
  const items: [ItemId, number][] = []
  for (const [id, n] of r.needs) { const c = have.count(id); if (c < n) items.push([id, n - c]) }
  return { facility, items }
}

export function canMake(r: Recipe, have: Stock, fac: Facilities): boolean {
  const l = lacks(r, have, fac)
  return !l.facility && !l.items.length
}

/** How many times in a row a recipe could be made now. */
export function timesCanMake(r: Recipe, have: Stock, fac: Facilities): number {
  if (lacks(r, have, fac).facility) return 0
  let k = Infinity
  for (const [id, n] of r.needs) k = Math.min(k, Math.floor(have.count(id) / n))
  return isFinite(k) ? k : 0
}

/** Make it once: uses the items, adds what it makes. False (and nothing changes) if it can't be made. */
export function craft(id: RecipeId, have: Stock, fac: Facilities): boolean {
  const r = RECIPES[id]
  if (!r || !canMake(r, have, fac)) return false
  for (const [it, n] of r.needs) have.remove(it, n)
  have.add(r.makes, r.n)
  return true
}

export interface CraftRow { id: RecipeId; name: string; n: number; note: string; needs: string; why: string; times: number }

/** The crafting screen's list: what you can make now first, then what's missing the least, in the table's order. */
export function craftList(have: Stock, fac: Facilities): CraftRow[] {
  const rows = RECIPE_IDS.map((id, i) => {
    const r = RECIPES[id], l = lacks(r, have, fac)
    const why = l.facility ? `Needs a ${l.facility}` : l.items.length ? `Short of ${l.items.map(([it, n]) => `${n} ${ITEMS[it].name.toLowerCase()}`).join(', ')}` : ''
    const missing = (l.facility ? 100 : 0) + l.items.reduce((a, [, n]) => a + n, 0)
    return {
      i, missing,
      row: {
        id, name: ITEMS[r.makes].name, n: r.n, note: r.note, why, times: timesCanMake(r, have, fac),
        needs: r.needs.map(([it, n]) => `${n} ${ITEMS[it].name.toLowerCase()}`).join(' + ') + (r.at ? ` · at the ${CRAFTING.names[r.at]}` : ''),
      },
    }
  })
  rows.sort((a, b) => (a.missing === 0 ? 0 : 1) - (b.missing === 0 ? 0 : 1) || (a.missing ? a.missing - b.missing : 0) || a.i - b.i)
  return rows.map((x) => x.row)
}

/** Two piles counted as one (Step 63: on the day screen, the dump's store and what you carry). Uses come out of
 *  `first` before `second`; what's made goes to `second` (you). */
export function pooled(first: Stock, second: Stock): Stock {
  return {
    count: (id) => first.count(id) + second.count(id),
    add: (id, n) => second.add(id, n),
    remove: (id, n) => { const a = first.remove(id, n); return a + (a < n ? second.remove(id, n - a) : 0) },
  }
}
