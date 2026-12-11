// The section's supplies (plan Step 61): food, medicine, ammunition, materials, fuel, shared by the whole squad.
// Each night the men eat and the stoves and lamps burn fuel; the fight uses ammunition; building uses materials
// (Step 64); the Aid Post and patching men up use medicine. Finds handed in at the day screen add to them.
// Plain code: no three, no page, so it can be tested.
import { difficulty } from './difficulty.ts'

export type Supply = 'food' | 'medicine' | 'ammo' | 'materials' | 'fuel'
export const SUPPLY_IDS: Supply[] = ['food', 'medicine', 'ammo', 'materials', 'fuel']

export type Stock = Record<Supply, number>

/** Tim: change these. */
export const SUPPLIES = {
  names: { food: 'Food', medicine: 'Medicine', ammo: 'Ammunition', materials: 'Materials', fuel: 'Fuel' } as Record<Supply, string>,
  /** What the section starts the campaign with. */
  start: { food: 60, medicine: 12, ammo: 1500, materials: 20, fuel: 14 } as Stock,
  /** Each night: food per man alive (the player counts as one), fuel for the stoves and lamps. */
  foodPerMan: 1,
  fuelPerNight: 2,
  /** Ammunition: rounds per man per night, plus rounds per zombie the line put down. */
  ammoPerMan: 12,
  ammoPerKill: 2,
  /** Medicine: one for each man patched up at dawn (hurt, but alive). */
  medicinePerWounded: 1,
  /** Out of ammunition: the squad fires this much as often (they're counting rounds). Out of food: they start hurt. */
  outOfAmmoFire: 0.4,
  hungryHp: 0.7,
  /** What a find is worth to the section when handed in (per item). Items not listed aren't supplies. */
  worth: {
    ration: { food: 1 }, water: { food: 0.5 }, rum: { food: 0.5 },
    medicine: { medicine: 1 }, bandage: { medicine: 0.25 }, splint: { medicine: 0.5 },
    rifleRounds: { ammo: 1 }, pistolRounds: { ammo: 1 }, shells: { ammo: 1 },
    timber: { materials: 1 }, sack: { materials: 0.25 }, sandbag: { materials: 1 }, wire: { materials: 1 }, wireCoil: { materials: 3 }, scrap: { materials: 0.5 },
    petrol: { fuel: 1 },
  } as Record<string, Partial<Stock>>,
}

export function startStock(): Stock { const k = difficulty().supplies; const o = { ...SUPPLIES.start }; for (const s of SUPPLY_IDS) o[s] = round1(o[s] * k); return o } // Step 87

/** What one night costs: men alive (squad + the player), zombies the line put down, men patched up at dawn.
 *  `foodMul`: the Field Kitchen's saving (Step 67, rules/kitchen.ts). */
export function nightCost(men: number, kills: number, wounded: number, foodMul = 1): Stock {
  return {
    food: Math.round(men * SUPPLIES.foodPerMan * foodMul * 10) / 10,
    medicine: wounded * SUPPLIES.medicinePerWounded,
    ammo: men * SUPPLIES.ammoPerMan + kills * SUPPLIES.ammoPerKill,
    materials: 0,
    fuel: SUPPLIES.fuelPerNight,
  }
}

/** Take a night's cost (never below 0). Returns the new stock and what ran short (asked for but not there). */
export function spendNight(s: Stock, cost: Stock): { stock: Stock; short: Supply[] } {
  const stock = { ...s }, short: Supply[] = []
  for (const k of SUPPLY_IDS) {
    if (cost[k] > stock[k] + 1e-9) short.push(k)
    stock[k] = Math.max(0, round1(stock[k] - cost[k]))
  }
  return { stock, short }
}

/** How many nights a supply lasts at this rate (Infinity if it isn't used). */
export function nightsLeft(have: number, perNight: number): number {
  return perNight > 0 ? Math.floor(have / perNight + 1e-9) : Infinity
}

/** What a pile of finds is worth to the section, and which of them count (the rest stay with you). */
export function worthOf(items: { id: string; n: number }[]): { add: Stock; used: { id: string; n: number }[] } {
  const add: Stock = { food: 0, medicine: 0, ammo: 0, materials: 0, fuel: 0 }, used: { id: string; n: number }[] = []
  for (const it of items) {
    const w = SUPPLIES.worth[it.id]
    if (!w || it.n <= 0) continue
    for (const k of SUPPLY_IDS) add[k] = round1(add[k] + (w[k] ?? 0) * it.n * difficulty().supplies) // Step 87
    used.push({ ...it })
  }
  return { add, used }
}

export function addStock(a: Stock, b: Partial<Stock>): Stock {
  const o = { ...a }
  for (const k of SUPPLY_IDS) o[k] = round1(o[k] + (b[k] ?? 0))
  return o
}

/** From a save: no supplies saved (an older save) gives the starting stock; a bad number in one gives 0. */
export function loadStock(raw: unknown): Stock {
  const o = startStock()
  if (!raw || typeof raw !== 'object') return o
  const r = raw as Partial<Stock>
  for (const k of SUPPLY_IDS) { const v = r[k]; o[k] = typeof v === 'number' && isFinite(v) ? Math.max(0, v) : 0 }
  return o
}

const round1 = (x: number) => Math.round(x * 10) / 10
