// Holdfast buildings (genre plan C7) and the placing rules (C6's grid): costs in materials (M), build points (BP),
// upkeep, workers, footprint (m). Effects are read by the daily tick and morale. Plain code: no three, no page.
import { researchFx, RESEARCH_FX } from './research.ts'
import type { Colony, DayMods } from './colony.ts'
import { MORALE, type ColonyFacts } from './morale.ts'

export type BuildingId = 'bunkhouse' | 'garden' | 'raintanks' | 'kitchen' | 'infirmary' | 'workshop' | 'watchtower' | 'storage' | 'generator' | 'radiomast' | 'bench'
  | 'turret' | 'workshop2' | 'sniperroost' | 'trainingyard' | 'fieldclinic' | 'marketstall' | 'greenhouse' | 'armoury' | 'barracks'

export interface BuildingDef {
  name: string; materials: number; medicine?: number; bp: number; needsPower?: boolean; needsResearch?: string; needsLeader?: string
  w: number; d: number; beds?: number; workers?: number; does: string
}

/** Tim: every building. w x d: footprint in metres (multiples of the 2 m grid). */
export const BUILDINGS: Record<BuildingId, BuildingDef> = {
  bunkhouse: { name: 'Bunkhouse', materials: 6, bp: 40, w: 6, d: 4, beds: 4, does: '4 beds' },
  garden: { name: 'Garden', materials: 5, bp: 30, w: 6, d: 6, workers: 2, does: '+1.5 food a day per farmer' },
  raintanks: { name: 'Rain Tanks', materials: 4, bp: 20, w: 2, d: 2, does: 'water; the garden needs it after day 10' },
  kitchen: { name: 'Kitchen', materials: 8, bp: 50, w: 4, d: 4, does: 'hot meals: +5 morale, 15% less food eaten' },
  infirmary: { name: 'Infirmary', materials: 10, medicine: 2, bp: 60, w: 6, d: 4, does: 'heals; infection x0.5' },
  workshop: { name: 'Workshop', materials: 10, bp: 60, w: 6, d: 4, does: 'repairs, tier 2 crafting' },
  watchtower: { name: 'Watchtower', materials: 8, bp: 40, w: 2, d: 2, does: 'see swarms 40 m sooner, +5 morale' },
  storage: { name: 'Storage', materials: 6, bp: 30, w: 4, d: 4, does: '+50% stock caps' },
  generator: { name: 'Generator', materials: 12, bp: 60, w: 2, d: 2, does: 'power 10; 2 fuel a day; noise heat 3 an hour' },
  radiomast: { name: 'Radio Mast', materials: 10, bp: 50, w: 2, d: 2, needsPower: true, needsResearch: 'radionet', does: 'recruit calls; swarm warnings 4 hours sooner' },
  bench: { name: 'Research Bench', materials: 12, bp: 60, w: 4, d: 2, needsPower: true, does: 'research' },
  // research buildings (Step C15): 3 materials + 2 parts in the plan; parts are not a supply here, so 5 materials
  turret: { name: 'Auto-turret', materials: 5, bp: 40, w: 2, d: 2, needsPower: true, needsResearch: 'turrets', does: 'shoots the dead within 26 m; uses ammo' },
  // leader buildings (Step C16)
  workshop2: { name: 'Workshop II', materials: 12, bp: 60, w: 6, d: 4, needsLeader: 'foreman', does: 'repairs +50%' },
  sniperroost: { name: 'Sniper Roost', materials: 14, bp: 80, w: 2, d: 2, needsLeader: 'foreman', needsResearch: 'leader', does: 'a covered tower with a scoped rifle' },
  trainingyard: { name: 'Training Yard', materials: 10, bp: 60, w: 6, d: 6, needsLeader: 'marshal', does: '+25% skill experience' },
  fieldclinic: { name: 'Field Clinic', materials: 12, medicine: 3, bp: 80, w: 6, d: 4, needsLeader: 'marshal', needsResearch: 'leader', does: 'heals all injuries overnight; cures infection within 2 days' },
  marketstall: { name: 'Market Stall', materials: 8, bp: 40, w: 4, d: 2, needsLeader: 'broker', does: 'trade 3 of one supply for 1 of another; a trader every 3 days' },
  greenhouse: { name: 'Greenhouse', materials: 14, bp: 80, w: 6, d: 6, needsLeader: 'broker', needsResearch: 'leader', does: '+3 food a day' },
  armoury: { name: 'Armoury', materials: 12, bp: 60, w: 4, d: 4, needsLeader: 'warden', does: 'craft any ammo' },
  barracks: { name: 'Barracks', materials: 12, bp: 60, w: 8, d: 4, beds: 6, needsLeader: 'warden', needsResearch: 'leader', does: '6 beds, -3 morale' },
}
export const BUILDING_IDS = Object.keys(BUILDINGS) as BuildingId[]

/** Tim: building numbers the colony reads, and the limits. */
export const BUILD = {
  grid: 2, maxBuildings: 24,
  /** Doing it yourself: build points a second while you hold interact, and the noise radius (m). */
  handBpPerSec: 10, handNoiseM: 25,
  gardenWaterAfterDay: 10,
  kitchen: { morale: 5, foodMul: 0.85 },
  infirmary: { infectionMul: 0.5 },
  storageCapMul: 1.5, baseCap: 40,
  generator: { power: 10, fuelPerDay: 2, heatPerHour: 3 },
  greenhouseFood: 3,
}

export interface Placed { id: BuildingId; x: number; z: number; rot: 0 | 1; bpDone: number; done: boolean }

/** The ground rect a building takes (a quarter turn swaps width and depth). */
export function footprint(p: { id: BuildingId; x: number; z: number; rot: 0 | 1 }): { x0: number; x1: number; z0: number; z1: number } {
  const b = BUILDINGS[p.id], w = p.rot ? b.d : b.w, d = p.rot ? b.w : b.d
  return { x0: p.x - w / 2, x1: p.x + w / 2, z0: p.z - d / 2, z1: p.z + d / 2 }
}

/** Snap a point to where a building of this size sits on the 2 m grid (its edges on grid lines). */
export function snap(id: BuildingId, x: number, z: number, rot: 0 | 1 = 0): { x: number; z: number } {
  const b = BUILDINGS[id], w = rot ? b.d : b.w, d = rot ? b.w : b.d, g = BUILD.grid
  const sx = (v: number, size: number) => Math.round((v - size / 2) / g) * g + size / 2
  return { x: sx(x, w), z: sx(z, d) }
}

export type Area = { x0: number; x1: number; z0: number; z1: number }
export type PlaceCheck = { ok: true } | { ok: false; why: string }

/** Can it go here? Inside an area you own, not on another building, within the limit, paid for, unlocked. */
export function canPlace(p: { id: BuildingId; x: number; z: number; rot: 0 | 1 }, placed: Placed[], areas: Area[], o: { materials: number; medicine: number; power: boolean; research: string[]; leader: string | null }): PlaceCheck {
  const b = BUILDINGS[p.id], f = footprint(p)
  if (placed.length >= BUILD.maxBuildings) return { ok: false, why: `at most ${BUILD.maxBuildings} buildings` }
  if (b.needsLeader && b.needsLeader !== o.leader) return { ok: false, why: `needs a ${b.needsLeader} leader` }
  if (b.needsResearch && !o.research.includes(b.needsResearch)) return { ok: false, why: 'needs research' }
  if (b.needsPower && !o.power) return { ok: false, why: 'needs power' }
  if (!areas.some((a) => f.x0 >= a.x0 - 1e-9 && f.x1 <= a.x1 + 1e-9 && f.z0 >= a.z0 - 1e-9 && f.z1 <= a.z1 + 1e-9)) return { ok: false, why: 'outside the Holdfast and your outposts' }
  for (const q of placed) { const g = footprint(q); if (f.x0 < g.x1 - 1e-9 && f.x1 > g.x0 + 1e-9 && f.z0 < g.z1 - 1e-9 && f.z1 > g.z0 + 1e-9) return { ok: false, why: `on top of the ${BUILDINGS[q.id].name}` } }
  if (o.materials < b.materials) return { ok: false, why: `needs ${b.materials} materials` }
  if ((b.medicine ?? 0) > o.medicine) return { ok: false, why: `needs ${b.medicine} medicine` }
  return { ok: true }
}

/** Put build points into the first unfinished buildings in order; returns the names finished. */
export function spendBuildPoints(placed: Placed[], pts: number): { left: number; finished: string[] } {
  const finished: string[] = []
  for (const p of placed) {
    if (p.done || pts <= 0) continue
    const need = BUILDINGS[p.id].bp - p.bpDone, n = Math.min(need, pts)
    p.bpDone += n; pts -= n
    if (p.bpDone >= BUILDINGS[p.id].bp - 1e-9) { p.done = true; finished.push(BUILDINGS[p.id].name) }
  }
  return { left: pts, finished }
}

const count = (placed: Placed[], id: BuildingId) => placed.filter((p) => p.done && p.id === id).length

/** What the finished buildings give: beds, farms, generators, kitchen, watchtower... */
export function buildingFacts(placed: Placed[]): { beds: number; farms: number; generators: number; kitchen: boolean; watchtower: boolean; infirmary: boolean; storageCap: number; rainTanks: boolean; radio: boolean; research: boolean; greenhouses: number; barracks: number } {
  const beds = placed.filter((p) => p.done).reduce((n, p) => n + (BUILDINGS[p.id].beds ?? 0), 0)
  return {
    beds, farms: count(placed, 'garden'), generators: count(placed, 'generator'), kitchen: count(placed, 'kitchen') > 0,
    watchtower: count(placed, 'watchtower') > 0, infirmary: count(placed, 'infirmary') > 0,
    storageCap: BUILD.baseCap * Math.pow(BUILD.storageCapMul, count(placed, 'storage')), rainTanks: count(placed, 'raintanks') > 0,
    radio: count(placed, 'radiomast') > 0, research: count(placed, 'bench') > 0, greenhouses: count(placed, 'greenhouse'), barracks: count(placed, 'barracks'),
  }
}

/** Copy the buildings' effects into the colony before its daily tick (farms need water after day 10). */
export function applyBuildings(c: Colony, placed: Placed[]): void {
  const f = buildingFacts(placed)
  c.farms = c.day > BUILD.gardenWaterAfterDay && !f.rainTanks ? 0 : f.farms
  c.generators = f.generators
  if (!f.generators) c.power = false
}

/** The morale facts the buildings decide. */
export function moraleFacts(c: Colony, placed: Placed[], o: { pillarLeader: boolean; hotheads: number }): ColonyFacts {
  const f = buildingFacts(placed)
  return { watchtower: f.watchtower, beds: f.beds, people: c.people.length, hotMeals: f.kitchen, power: c.power, pillarLeader: o.pillarLeader, hotheads: o.hotheads, ...(f.barracks ? { barracks: f.barracks } : {}) }
}

/** Tim: what the rest of the buildings do each day (the Infirmary's healing, the Workshop's repair points...). */
export const BUILDING_DAY = { infirmaryHeal: 1.5, workshopRepair: 4, workshop2RepairMul: 1.5, fieldClinicHealAll: true, fieldClinicCureBelow: 0.7 }

/** One day's building effects: the tick's modifiers and a line in the daily report for each finished building. */
export function buildingDay(c: Colony, placed: Placed[], o: { research?: readonly string[] } = {}): { mods: DayMods; report: string[]; repairPts: number; xpMul: number } {
  const f = buildingFacts(placed)
  const has = (id: BuildingId) => count(placed, id) > 0
  const fx = researchFx(o.research ?? [])
  const clinic = count(placed, 'fieldclinic') > 0
  const mods: DayMods = {
    cap: f.storageCap, farmAdd: fx.farmAdd,
    // the Antiviral cures a bite a day old; the Marshal's Field Clinic one up to two days old
    antiviral: clinic ? { below: BUILDING_DAY.fieldClinicCureBelow, medicine: RESEARCH_FX.antiviralMedicine } : fx.antiviral ? { below: RESEARCH_FX.antiviralBelow, medicine: RESEARCH_FX.antiviralMedicine } : undefined,
  }
  const report: string[] = []
  let repairPts = 0, xpMul = 1
  const people = c.people.length
  if (f.beds) report.push(`Beds: ${f.beds} for ${people}${f.beds < people ? ` (${people - f.beds} sleep rough)` : ''}`)
  if (f.farms) report.push(c.farms ? `Garden: ${c.farms} plot${c.farms > 1 ? 's' : ''} worked` : 'Garden: dry; it needs Rain Tanks after day 10')
  if (f.rainTanks) report.push('Rain Tanks: the garden has water')
  if (f.kitchen) { mods.foodMul = BUILD.kitchen.foodMul; report.push(`Kitchen: hot meals, ${Math.round((1 - BUILD.kitchen.foodMul) * 100)}% less food eaten`) }
  if (f.infirmary) { mods.infectionMul = BUILD.infirmary.infectionMul; mods.healMul = (o.research?.includes('medicine1') ? BUILDING_DAY.infirmaryHeal : 1) * 1.2; report.push('Infirmary: the sick are tended, infection slowed') }
  if (has('workshop')) { repairPts += BUILDING_DAY.workshopRepair; report.push(`Workshop: ${BUILDING_DAY.workshopRepair} repair points`) }
  if (has('workshop2')) { repairPts *= BUILDING_DAY.workshop2RepairMul; report.push('Workshop II: repairs half as fast again') }
  if (f.watchtower) report.push('Watchtower: a lookout watches the roads')
  report.push(`Storage: room for ${Math.round(f.storageCap)} of each supply`)
  if (f.generators) report.push(c.power ? `Generator: power on (${f.generators * BUILD.generator.fuelPerDay} fuel a day)` : 'Generator: no fuel, no power')
  if (f.radio) report.push(c.power ? 'Radio Mast: listening for survivors and swarms' : 'Radio Mast: silent without power')
  if (f.research) report.push(c.power ? 'Research Bench: working' : 'Research Bench: dark without power')
  if (has('turret')) report.push(c.power ? `Auto-turret: ${count(placed, 'turret')} guarding the yard (they use ammo)` : 'Auto-turret: silent without power')
  if (f.greenhouses) { mods.foodAdd = f.greenhouses * BUILD.greenhouseFood; report.push(`Greenhouse: +${mods.foodAdd} food`) }
  if (f.barracks) report.push(`Barracks: ${f.barracks * 6} more beds, cramped (${MORALE.lasting.perBarracks} morale)`)
  if (has('trainingyard')) { xpMul = 1.25; report.push('Training Yard: +25% skill experience') }
  if (has('fieldclinic')) { mods.healAll = BUILDING_DAY.fieldClinicHealAll; report.push('Field Clinic: every injury healed overnight; bites up to 2 days old cured') }
  if (has('marketstall')) report.push('Market Stall: open for trade')
  if (has('armoury')) report.push('Armoury: any ammo can be made')
  if (has('sniperroost')) report.push('Sniper Roost: manned')
  return { mods, report, repairPts, xpMul }
}
