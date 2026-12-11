// The section's base (plan Step 64): fixed slots along the support trench (6 small, 3 large) where facilities are
// built from materials on the day screen. Each facility has levels 1-3, a build cost and a daily upkeep. Work
// ordered on the day screen is done in the next night (a work party leaves the line to hammer at it) and is
// finished at dawn. Plain code: no three, no page, so it can be tested.
import { SUPPLY_IDS, type Stock, type Supply } from './rules/supplies.ts'

export type FacilityId = 'aidPost' | 'workshop' | 'kitchen' | 'bunks' | 'shelter'
export type SlotSize = 'small' | 'large'

export interface Level {
  /** What building (or upgrading to) this level costs, from the section's supplies. */
  cost: Partial<Stock>
  /** What it uses each day once built. */
  upkeep: Partial<Stock>
  /** What this level does, one line. */
  does: string
}

export interface FacilityDef { name: string; size: SlotSize; levels: Level[] }

/** Tim: change these. */
export const BASE = {
  /** Slot places on the support trench floor, against its back wall (x, z). Small ones fit a 1.5 m model, large 3.4 m. */
  slots: {
    small: [[-15.3, 40.45], [-8.6, 40.45], [-3.8, 40.45], [-0.8, 40.45], [20.2, 40.45], [28.5, 40.45]] as [number, number][],
    large: [[-23.5, 40.45], [4.8, 40.45], [15.5, 40.45]] as [number, number][],
  },
  /** Men taken off the line for the night for each job being built. */
  workers: 2,
  facilities: {
    aidPost: {
      name: 'Aid Post', size: 'large', levels: [
        { cost: { materials: 8 }, upkeep: { medicine: 1 }, does: 'Heals the wounded between nights, makes splints' },
        { cost: { materials: 10, medicine: 3 }, upkeep: { medicine: 1 }, does: 'Treats bites before they turn, makes serum' },
        { cost: { materials: 14, medicine: 5 }, upkeep: { medicine: 2 }, does: 'Heals faster still' },
      ],
    },
    workshop: {
      name: 'Workshop', size: 'large', levels: [
        { cost: { materials: 10 }, upkeep: { fuel: 1 }, does: 'Repairs, demolition charges, rifle rounds' },
        { cost: { materials: 14, fuel: 2 }, upkeep: { fuel: 1 }, does: 'Weapon mods' },
        { cost: { materials: 18, fuel: 4 }, upkeep: { fuel: 2 }, does: 'Faster, better repairs' },
      ],
    },
    kitchen: {
      name: 'Field Kitchen', size: 'small', levels: [
        { cost: { materials: 6 }, upkeep: { fuel: 1 }, does: 'Hot meals: less food used each night' },
        { cost: { materials: 8, fuel: 2 }, upkeep: { fuel: 1 }, does: 'A rum store' },
        { cost: { materials: 10, fuel: 3 }, upkeep: { fuel: 1 }, does: 'Rations for raids' },
      ],
    },
    bunks: {
      name: 'Dugout bunks', size: 'large', levels: [
        { cost: { materials: 10 }, upkeep: {}, does: 'Sleeps 8' },
        { cost: { materials: 8 }, upkeep: {}, does: 'Sleeps 10' },
        { cost: { materials: 8 }, upkeep: {}, does: 'Sleeps 12' },
      ],
    },
    shelter: {
      name: 'Trench shelter', size: 'small', levels: [
        { cost: { materials: 4 }, upkeep: {}, does: 'Sleeps 3' },
        { cost: { materials: 4 }, upkeep: {}, does: 'Sleeps 4' },
        { cost: { materials: 5 }, upkeep: {}, does: 'Sleeps 5' },
      ],
    },
  } as Record<FacilityId, FacilityDef>,
  /** Beds by level (bunks and shelters). */
  beds: { bunks: [8, 10, 12], shelter: [3, 4, 5] } as Partial<Record<FacilityId, number[]>>,
}

export const FACILITY_IDS = Object.keys(BASE.facilities) as FacilityId[]

/** A slot's facility: the level finished (0 while the first build is under way) and the level being built tonight (0: none). */
export interface Built { id: FacilityId; level: number; next: number }

export interface BaseData { slots: (Built | null)[] }

/** Slots in order: the small ones, then the large ones. */
export function slotCount(): number { return BASE.slots.small.length + BASE.slots.large.length }
export function slotSize(i: number): SlotSize { return i < BASE.slots.small.length ? 'small' : 'large' }
export function slotAt(i: number): [number, number] {
  const n = BASE.slots.small.length
  return i < n ? BASE.slots.small[i] : BASE.slots.large[i - n]
}

export function newBase(): BaseData { return { slots: new Array(slotCount()).fill(null) } }

function affords(stock: Stock, cost: Partial<Stock>): Supply[] {
  return SUPPLY_IDS.filter((k) => (cost[k] ?? 0) > stock[k] + 1e-9)
}

function pay(stock: Stock, cost: Partial<Stock>): Stock {
  const o = { ...stock }
  for (const k of SUPPLY_IDS) o[k] = Math.round((o[k] - (cost[k] ?? 0)) * 10) / 10
  return o
}

/** The cost of the next piece of work at slot i (a new build of `id`, or the next level of what stands there). */
export function nextCost(b: BaseData, i: number, id?: FacilityId): Partial<Stock> | null {
  const s = b.slots[i]
  if (!s) return id ? BASE.facilities[id].levels[0].cost : null
  if (s.next || s.level >= BASE.facilities[s.id].levels.length) return null
  return BASE.facilities[s.id].levels[s.level].cost
}

/** Why work can't be ordered ('' if it can). `id` for a new build on an empty slot; none to upgrade. */
export function whyNot(b: BaseData, i: number, stock: Stock, id?: FacilityId): string {
  if (i < 0 || i >= b.slots.length) return 'No such slot'
  const s = b.slots[i]
  if (s) {
    if (id && id !== s.id) return 'Something already stands there'
    if (s.next) return 'Already being built tonight'
    if (s.level >= BASE.facilities[s.id].levels.length) return 'Fully built'
  } else {
    if (!id) return 'Nothing to upgrade'
    if (BASE.facilities[id].size !== slotSize(i)) return `Needs a ${BASE.facilities[id].size} slot`
  }
  const short = affords(stock, nextCost(b, i, id)!)
  return short.length ? `Not enough ${short.join(', ')}` : ''
}

/** Order work at slot i (a new `id`, or the next level): pays for it, and it's built in the next night. */
export function order(b: BaseData, i: number, stock: Stock, id?: FacilityId): { base: BaseData; stock: Stock } | null {
  if (whyNot(b, i, stock, id)) return null
  const cost = nextCost(b, i, id)!
  const slots = b.slots.map((s) => (s ? { ...s } : null))
  const s = slots[i]
  slots[i] = s ? { ...s, next: s.level + 1 } : { id: id!, level: 0, next: 1 }
  return { base: { slots }, stock: pay(stock, cost) }
}

/** Slots with work under way tonight. */
export function jobs(b: BaseData): number[] { return b.slots.flatMap((s, i) => (s && s.next ? [i] : [])) }

/** Dawn: tonight's work is finished. Returns the new base and the slots finished. */
export function finishWork(b: BaseData): { base: BaseData; done: number[] } {
  const done = jobs(b)
  return { base: { slots: b.slots.map((s) => (s && s.next ? { ...s, level: s.next, next: 0 } : s ? { ...s } : null)) }, done }
}

/** What the built facilities use each day. */
export function upkeep(b: BaseData): Stock {
  const o: Stock = { food: 0, medicine: 0, ammo: 0, materials: 0, fuel: 0 }
  for (const s of b.slots) {
    if (!s || !s.level) continue
    const u = BASE.facilities[s.id].levels[s.level - 1].upkeep
    for (const k of SUPPLY_IDS) o[k] += u[k] ?? 0
  }
  return o
}

/** The best finished level of each facility (crafting's `Facilities`). */
export function levels(b: BaseData): Partial<Record<FacilityId, number>> {
  const o: Partial<Record<FacilityId, number>> = {}
  for (const s of b.slots) if (s && s.level) o[s.id] = Math.max(o[s.id] ?? 0, s.level)
  return o
}

/** Beds in the finished bunks and shelters. */
export function beds(b: BaseData): number {
  let n = 0
  for (const s of b.slots) if (s && s.level) n += BASE.beds[s.id]?.[s.level - 1] ?? 0
  return n
}

/** From a save: unknown facilities and bad numbers are dropped; no base saved gives an empty one. */
export function loadBase(raw: unknown): BaseData {
  const b = newBase()
  const r = raw as { slots?: unknown } | null
  if (!r || typeof r !== 'object' || !Array.isArray(r.slots)) return b
  r.slots.slice(0, b.slots.length).forEach((x, i) => {
    const q = x as Partial<Built> | null
    if (!q || typeof q !== 'object' || !q.id || !(q.id in BASE.facilities) || BASE.facilities[q.id].size !== slotSize(i)) return
    const max = BASE.facilities[q.id].levels.length
    const level = Number.isInteger(q.level) ? Math.min(max, Math.max(0, q.level!)) : 0
    const next = Number.isInteger(q.next) && q.next === level + 1 && q.next <= max ? q.next! : 0
    if (level || next) b.slots[i] = { id: q.id, level, next }
  })
  return b
}
