// Holdfast's colony economy (genre plan C4): jobs, upkeep and the daily tick at dawn. Survivors off-screen are numbers,
// not walked around (phones). Plain code: no three, no page (plan rule R6).
import { survivorEffects, gainStanding, STANDING, type Survivor, type JobId } from './people.ts'

export type Supply = 'food' | 'medicine' | 'ammo' | 'materials' | 'fuel'
export const SUPPLIES: Supply[] = ['food', 'medicine', 'ammo', 'materials', 'fuel']
export type Stock = Record<Supply, number>

/** Tim: what each job does in a day. */
export const JOBS: Record<JobId, { lootPerDay?: Partial<Stock>; riskPerDay?: number; buildPts?: number; nightDefence?: number; food?: number; heal?: number; infectionSlow?: number; fuelSave?: number; repairPts?: number; researchPts?: number }> = {
  idle: {},
  scavenger: { lootPerDay: { food: 1, medicine: 0.4, ammo: 0.6, materials: 1, fuel: 0.4 }, riskPerDay: 0.06 },
  builder: { buildPts: 10 },
  guard: { nightDefence: 1 },
  farmer: { food: 1.5 },
  medic: { heal: 20, infectionSlow: 0.5 },
  mechanic: { fuelSave: 0.25, repairPts: 8 },
  researcher: { researchPts: 10 },
}

/** Tim: upkeep, what a scavenger's bad day looks like, and what running short does. */
export const UPKEEP = {
  foodPerSurvivor: 1, medicinePerInjured: 0.5, fuelPerGenerator: 2,
  /** A scavenger's failed risk roll: injured / bitten / lost (shares, add to 1). */
  risk: { injured: 0.7, bitten: 0.2, lost: 0.1 },
  riskInjury: 35,
  /** Each day with no food: morale and health lost per survivor. With no medicine: the injured get worse. */
  starveMorale: -10, starveHealth: -10, untreatedWorse: 10,
  /** Infection a day (0..1; at 1 they turn). A medic multiplies it by infectionSlow. */
  infectionPerDay: 0.34,
  /** Farmers per farm that can work it. */
  farmersPerFarm: 2,
  /** Wounds heal by this much a day on their own. */
  restHeal: 5,
  /** Health back each fed day. */
  fedHeal: 5,
}

export interface Colony {
  day: number
  people: Survivor[]
  stock: Stock
  /** Counts of buildings that matter to the tick (buildings.ts fills these in Step C7). */
  farms: number
  generators: number
  power: boolean
  /** Running totals spent by builds (C6/C7), research (C15) and repairs. */
  buildPts: number
  researchPts: number
  repairPts: number
  nightDefence: number
  /** Days the colony has gone short of each supply in a row. */
  short: Record<Supply, number>
  dead: { name: string; cause: string; day: number }[]
  /** Morale -100..100 (morale.ts works it out; the tick only reads and nudges it). */
  morale: number
}

export function newColony(people: Survivor[], stock: Partial<Stock> = {}): Colony {
  return {
    day: 1, people, stock: { food: 6, medicine: 2, ammo: 4, materials: 8, fuel: 2, ...stock }, farms: 0, generators: 0, power: false,
    buildPts: 0, researchPts: 0, repairPts: 0, nightDefence: 0, short: { food: 0, medicine: 0, ammo: 0, materials: 0, fuel: 0 }, dead: [], morale: 0,
  }
}

const take = (c: Colony, k: Supply, n: number): boolean => {
  const ok = c.stock[k] >= n - 1e-9
  c.stock[k] = Math.max(0, c.stock[k] - n)
  return ok
}
const round2 = (n: number) => Math.round(n * 100) / 100
const kill = (c: Colony, s: Survivor, cause: string) => { c.people = c.people.filter((p) => p !== s); c.dead.push({ name: s.name, cause, day: c.day }) }

/** One day passes (at dawn). `rnd` gives 0..1 rolls. `o.mods` lets the morale and difficulty layers scale things. */
/** What the buildings (buildings.ts buildingDay) and the morale / difficulty layers change in a day. */
export interface DayMods {
  upkeepMul?: number; lootMul?: number; xpMul?: number
  /** Food eaten (kitchen), infection speed (infirmary), medics' healing (infirmary, research), extra food (greenhouse). */
  foodMul?: number; infectionMul?: number; healMul?: number; foodAdd?: number
  /** Heal every injury overnight (Field Clinic). */
  healAll?: boolean
  /** Most of each supply the colony can store (storage). */
  cap?: number
  /** C15 research: extra food per working farmer (Gardening); fresh bites cured for medicine (Antiviral). */
  farmAdd?: number; antiviral?: { below: number; medicine: number }
}

export function dayTick(c: Colony, rnd: () => number, o: DayMods = {}): string[] {
  const report: string[] = []
  const upkeepMul = o.upkeepMul ?? 1, lootMul = o.lootMul ?? 1, xpMul = o.xpMul ?? 1
  const working = (j: JobId) => c.people.filter((p) => p.job === j && p.injured < 60)
  // 1. jobs
  for (const s of working('scavenger')) {
    const fx = survivorEffects(s)
    if (rnd() < (JOBS.scavenger.riskPerDay ?? 0)) {
      const r = rnd()
      if (r < UPKEEP.risk.injured) { s.injured = Math.min(100, s.injured + UPKEEP.riskInjury); report.push(`${s.name} was hurt out scavenging`) }
      else if (r < UPKEEP.risk.injured + UPKEEP.risk.bitten) { s.infected = Math.max(s.infected, 0.01); report.push(`${s.name} was bitten out scavenging`) }
      else { kill(c, s, 'lost scavenging'); report.push(`${s.name} did not come back`); continue }
    }
    const got: string[] = []
    for (const [k, v] of Object.entries(JOBS.scavenger.lootPerDay!) as [Supply, number][]) {
      const n = v * fx.scavengeMul * lootMul
      c.stock[k] = round2(c.stock[k] + n)
      got.push(`${n.toFixed(1)} ${k}`)
    }
    gainStanding(s, STANDING.xp.rucksack * 0.2 * xpMul, rnd)
    report.push(`${s.name} brought back ${got.join(', ')}`)
  }
  const farmers = working('farmer').slice(0, c.farms * UPKEEP.farmersPerFarm)
  for (const s of farmers) { const n = (JOBS.farmer.food ?? 0) + survivorEffects(s).farmAdd + (o.farmAdd ?? 0); c.stock.food = round2(c.stock.food + n) }
  if (farmers.length) report.push(`The garden gave ${round2(farmers.reduce((t, s) => t + (JOBS.farmer.food ?? 0) + survivorEffects(s).farmAdd + (o.farmAdd ?? 0), 0))} food`)
  for (const s of working('builder')) c.buildPts += (JOBS.builder.buildPts ?? 0) * survivorEffects(s).buildMul
  c.researchPts += working('researcher').length * (JOBS.researcher.researchPts ?? 0)
  const mechanics = working('mechanic')
  c.repairPts += mechanics.length * (JOBS.mechanic.repairPts ?? 0)
  c.nightDefence = working('guard').length * (JOBS.guard.nightDefence ?? 0)
  const medics = working('medic')
  // 2. upkeep
  const n = c.people.length
  if (o.foodAdd) c.stock.food = round2(c.stock.food + o.foodAdd)
  const fed = take(c, 'food', UPKEEP.foodPerSurvivor * n * upkeepMul * (o.foodMul ?? 1))
  c.short.food = fed ? 0 : c.short.food + 1
  if (!fed) {
    for (const s of c.people) { s.health = Math.max(0, s.health + UPKEEP.starveHealth); s.morale = Math.max(-100, s.morale + UPKEEP.starveMorale) }
    c.morale = Math.max(-100, c.morale + UPKEEP.starveMorale)
    report.push('There was not enough food')
  } else for (const s of c.people) s.health = Math.min(100, s.health + UPKEEP.fedHeal)
  const hurt = c.people.filter((s) => s.injured > 0)
  const treated = take(c, 'medicine', UPKEEP.medicinePerInjured * hurt.length * upkeepMul)
  c.short.medicine = treated ? 0 : c.short.medicine + 1
  const heal = medics.reduce((t, s) => t + (JOBS.medic.heal ?? 0) * survivorEffects(s).healMul, 0) * (o.healMul ?? 1)
  for (const s of hurt) {
    if (!treated) { s.injured = Math.min(100, s.injured + UPKEEP.untreatedWorse); continue }
    s.injured = o.healAll ? 0 : Math.max(0, s.injured - UPKEEP.restHeal - heal / Math.max(1, hurt.length))
  }
  if (hurt.length && !treated) report.push('No medicine: the injured got worse')
  const fuelUse = UPKEEP.fuelPerGenerator * c.generators * Math.max(0.25, 1 - (JOBS.mechanic.fuelSave ?? 0) * mechanics.length) * upkeepMul
  if (c.generators > 0) {
    c.power = take(c, 'fuel', fuelUse)
    c.short.fuel = c.power ? 0 : c.short.fuel + 1
    if (!c.power) report.push('The fuel ran out: the power is off')
  }
  // 3. infection and wounds that kill (rolls you can name)
  const slow = medics.length ? (JOBS.medic.infectionSlow ?? 1) : 1
  for (const s of [...c.people]) {
    if (s.infected > 0 && o.antiviral && s.infected <= o.antiviral.below && c.stock.medicine >= o.antiviral.medicine) {
      c.stock.medicine = round2(c.stock.medicine - o.antiviral.medicine); s.infected = 0; report.push(`${s.name}'s bite was treated in time (antiviral)`)
    }
    if (s.infected > 0) {
      s.infected = Math.min(1, s.infected + UPKEEP.infectionPerDay * slow * (o.infectionMul ?? 1))
      if (s.infected >= 1) { kill(c, s, 'turned'); report.push(`${s.name} turned`); continue }
    }
    if (s.health <= 0) { kill(c, s, 'starved'); report.push(`${s.name} starved`); continue }
    if (s.injured >= 100) { kill(c, s, 'died of wounds'); report.push(`${s.name} died of their wounds`) }
  }
  if (o.cap !== undefined) for (const k of SUPPLIES) if (c.stock[k] > o.cap) { c.stock[k] = o.cap; report.push(`The store is full: some ${k} spoiled or was left behind`) }
  c.day++
  return report
}

/** Days of each supply left at today's use (Infinity when nothing uses it). */
export function daysLeft(c: Colony): Record<Supply, number> {
  const use: Stock = {
    food: UPKEEP.foodPerSurvivor * c.people.length - c.people.filter((p) => p.job === 'farmer').slice(0, c.farms * UPKEEP.farmersPerFarm).length * (JOBS.farmer.food ?? 0),
    medicine: UPKEEP.medicinePerInjured * c.people.filter((s) => s.injured > 0).length,
    ammo: 0, materials: 0,
    fuel: UPKEEP.fuelPerGenerator * c.generators,
  }
  return Object.fromEntries(SUPPLIES.map((k) => [k, use[k] > 0 ? c.stock[k] / use[k] : Infinity])) as Record<Supply, number>
}
