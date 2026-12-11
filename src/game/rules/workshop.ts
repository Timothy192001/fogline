// The Workshop (plan Step 66): guns and blades wear with use in Last Stand, and the Workshop repairs them for
// materials (cheaper each level); from level 2 it makes weapon mods from materials and scrap. A repair kit patches the
// gun in your hands anywhere. Ammunition and demolition charges are crafting recipes (crafting.ts).
// What a worn gun does (jams) comes in Step 73. Plain code: no three, no page, so it can be tested.
import type { ItemId } from '../inventory.ts'
import type { ModId } from './mods.ts'

/** Tim: change these. */
export const WORKSHOP = {
  /** Condition (1 = new, 0 = worn out) lost per shot, by gun; anything not listed loses `wearDefault`. */
  wear: { rifle: 0.0025, pistol: 0.002, shotgun: 0.003, semi: 0.002, smg: 0.0015, scoped: 0.0025, mg: 0.0012, flamer: 0.002, coil: 0.003 } as Record<string, number>,
  wearDefault: 0.0025,
  /** Condition a blade loses per blow that lands (the rifle butt doesn't wear). */
  meleeWear: { bayonet: 0.01, club: 0.008, spade: 0.012 } as Record<string, number>,
  /** Repairs at the Workshop: materials for each 10% put back, by Workshop level (0: no Workshop, no repairs). */
  repairPer10: [0, 1, 0.75, 0.5],
  /** What a repair kit puts back (used from the Kit screen on the gun in your hands). */
  kit: 0.4,
  /** Mods are made from this Workshop level; each costs section materials and items you carry or have in the dump. */
  modsFrom: 2,
  mods: {
    lug: { materials: 2, items: [['scrap', 1]] },
    scope: { materials: 4, items: [['scrap', 2]] },
    mag: { materials: 3, items: [['scrap', 3]] },
    sling: { materials: 1, items: [['cloth', 2]] },
    cap: { materials: 2, items: [['scrap', 2]] },
  } as Record<ModId, { materials: number; items: [ItemId, number][] }>,
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x))

/** Condition after one shot from `gun`. */
export function wearShot(cond: number, gun: string): number { return clamp01(cond - (WORKSHOP.wear[gun] ?? WORKSHOP.wearDefault)) }

/** Condition after one blow that lands with `melee` (the rifle butt and anything unlisted don't wear). */
export function wearBlow(cond: number, melee: string): number { return clamp01(cond - (WORKSHOP.meleeWear[melee] ?? 0)) }

/** Materials to put a weapon back to new at a Workshop of this level; null if there's no Workshop or nothing to mend. */
export function repairCost(cond: number, level: number): number | null {
  const per = WORKSHOP.repairPer10[Math.max(0, Math.min(WORKSHOP.repairPer10.length - 1, Math.floor(level)))]
  if (!per || cond >= 0.995) return null
  return Math.max(1, Math.ceil(((1 - cond) * 10) * per - 1e-9))
}

export function kitRepair(cond: number): number { return clamp01(cond + WORKSHOP.kit) }

/** "worn" words for a condition. */
export function condWord(cond: number): string {
  return cond >= 0.8 ? 'good' : cond >= 0.5 ? 'worn' : cond >= 0.2 ? 'badly worn' : 'falling apart'
}

/** Every weapon's condition, by key (`gun:<id>` or `melee:<id>`); 1 for anything not worn yet. */
export class Wear {
  cond: Record<string, number> = {}
  get(key: string): number { return this.cond[key] ?? 1 }
  set(key: string, v: number): void { v = clamp01(v); if (v >= 1) delete this.cond[key]; else this.cond[key] = Math.round(v * 10000) / 10000 }
  toJSON(): Record<string, number> { return { ...this.cond } }
  load(raw: unknown): void {
    this.cond = {}
    if (!raw || typeof raw !== 'object') return
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (/^(gun|melee):\w+$/.test(k) && typeof v === 'number' && isFinite(v)) this.set(k, v)
  }
}
