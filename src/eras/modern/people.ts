// Holdfast survivors as data (genre plan C3). Extends Fogline's people (rules/people.ts) without changing it: a
// Survivor is a Person (name, Fogline traits, nerve, skills) plus a job, standing (Stray -> Resident -> Pillar), morale,
// injuries, infection, a home, and up to one modern trait. Plain code: no three, no page (plan rule R6).
import { rollPerson, loadPeople, type Person } from '../../game/rules/people.ts'

export type JobId = 'idle' | 'scavenger' | 'builder' | 'guard' | 'farmer' | 'medic' | 'mechanic' | 'researcher'
export const JOB_IDS: JobId[] = ['idle', 'scavenger', 'builder', 'guard', 'farmer', 'medic', 'mechanic', 'researcher']
export type Standing = 'stray' | 'resident' | 'pillar'
export type ModernTraitId = 'mechanic' | 'nurse' | 'farmer' | 'lookout' | 'sprinter' | 'heavySleeper' | 'hothead' | 'hoarder'

/** Tim: the modern traits (what the card says and the numbers behind them). */
export const MODERN_TRAITS: Record<ModernTraitId, { name: string; does: string }> = {
  mechanic: { name: 'Mechanic', does: 'builds 25% faster' },
  nurse: { name: 'Nurse', does: 'heals others 30% more' },
  farmer: { name: 'Farmer', does: '+1 food a day working a farm' },
  lookout: { name: 'Lookout', does: 'watchtowers see 15% further' },
  sprinter: { name: 'Sprinter', does: 'runs 10% faster' },
  heavySleeper: { name: 'Heavy Sleeper', does: '-1 morale a day with no bed' },
  hothead: { name: 'Hothead', does: '+10% melee, but -3 morale to everyone else' },
  hoarder: { name: 'Hoarder', does: '+10% scavenging, -2 morale when supplies are under 2 days' },
}
export const MODERN_TRAIT_IDS = Object.keys(MODERN_TRAITS) as ModernTraitId[]
export const MODERN_NUMBERS = { mechanicBuild: 1.25, nurseHeal: 1.3, farmerFood: 1, lookoutRadius: 1.15, sprinterRun: 1.1, heavySleeperMorale: -1, hothead: { morale: -3, melee: 1.1 }, hoarder: { scavenge: 1.1, morale: -2, under: 2 } }

/** Tim: standing experience and thresholds. */
export const STANDING = { xp: { kill: 1, rucksack: 10, mission: 25 }, resident: 100, pillar: 300 }

/** Tim: what a Pillar brings everyone (one each, rolled when they become a Pillar). */
export const PILLAR_PERKS = {
  provider: { name: 'Provider', does: '+1 food a day', food: 1 },
  tough: { name: 'Tough Crowd', does: "+5% everyone's health", healthMul: 1.05 },
  scrapper: { name: 'Scrapper', does: '+1 material a day', materials: 1 },
  chemist: { name: 'Chemist', does: '+0.5 medicine a day', medicine: 0.5 },
  thinker: { name: 'Thinker', does: '+3 research a day', research: 3 },
  heart: { name: 'Big Heart', does: '+3 morale', morale: 3 },
} as const
export type PillarPerk = keyof typeof PILLAR_PERKS
export const PILLAR_PERK_IDS = Object.keys(PILLAR_PERKS) as PillarPerk[]

export interface Survivor extends Person {
  job: JobId
  standing: Standing
  standingXp: number
  /** Their own morale -100..100 (the colony's is morale.ts). */
  morale: number
  /** 0 healthy .. 100 down for good. */
  injured: number
  /** 0 none .. 1 turns. */
  infected: number
  home: string | null
  modern: ModernTraitId[]
  perk?: PillarPerk
  health: number
}

/** Tim: modern first names (fictional people). */
export const MODERN_NAMES = ['Ana', 'Mo', 'Priya', 'Jonah', 'Keisha', 'Tomas', 'Wren', 'Dev', 'Hollis', 'Sana', 'Rafe', 'Lucia', 'Bram', 'Ines', 'Cole', 'Noor',
  'Tess', 'Ezra', 'Mina', 'Owen', 'Yara', 'Dante', 'Juno', 'Kip', 'Lena', 'Marco', 'Nell', 'Oren', 'Pia', 'Quinn', 'Rosa', 'Seb']

/** A new survivor: a Fogline person re-named, with one modern trait (`r`: 0..1 rolls). */
export function rollSurvivor(r: () => number, taken: string[] = []): Survivor {
  const p = rollPerson(r, [])
  const free = MODERN_NAMES.filter((n) => !taken.includes(n))
  const pool = free.length ? free : MODERN_NAMES
  const name = pool[Math.floor(r() * pool.length) % pool.length]!
  const modern = [MODERN_TRAIT_IDS[Math.floor(r() * MODERN_TRAIT_IDS.length) % MODERN_TRAIT_IDS.length]!]
  return { ...p, name, job: 'idle', standing: 'stray', standingXp: 0, morale: 0, injured: 0, infected: 0, home: null, modern, health: 100 }
}

export const hasModern = (s: Survivor | undefined, t: ModernTraitId): boolean => !!s && s.modern.includes(t)

export function standingFor(xp: number): Standing { return xp >= STANDING.pillar ? 'pillar' : xp >= STANDING.resident ? 'resident' : 'stray' }

/** Add standing experience; returns true if they went up a standing. A new Pillar gets a perk (rolled with `r`). */
export function gainStanding(s: Survivor, xp: number, r: () => number = Math.random): boolean {
  const before = s.standing
  s.standingXp = Math.max(0, s.standingXp + xp)
  s.standing = standingFor(s.standingXp)
  if (s.standing === 'pillar' && !s.perk) s.perk = PILLAR_PERK_IDS[Math.floor(r() * PILLAR_PERK_IDS.length) % PILLAR_PERK_IDS.length]
  return s.standing !== before && (s.standing === 'resident' || s.standing === 'pillar') && before !== 'pillar'
}

/** What one survivor's modern traits do for their own work. */
export function survivorEffects(s: Survivor): { buildMul: number; healMul: number; farmAdd: number; watchMul: number; runMul: number; meleeMul: number; scavengeMul: number } {
  const N = MODERN_NUMBERS
  return {
    buildMul: hasModern(s, 'mechanic') ? N.mechanicBuild : 1,
    healMul: hasModern(s, 'nurse') ? N.nurseHeal : 1,
    farmAdd: hasModern(s, 'farmer') ? N.farmerFood : 0,
    watchMul: hasModern(s, 'lookout') ? N.lookoutRadius : 1,
    runMul: hasModern(s, 'sprinter') ? N.sprinterRun : 1,
    meleeMul: hasModern(s, 'hothead') ? N.hothead.melee : 1,
    scavengeMul: hasModern(s, 'hoarder') ? N.hoarder.scavenge : 1,
  }
}

/** Morale the colony's traits cost each day: hotheads (to everyone else), heavy sleepers without a bed, hoarders when low. */
export function traitMorale(people: Survivor[], o: { bedsShort: number; supplyDays: number }): number {
  let m = 0
  for (const s of people) {
    if (hasModern(s, 'hothead')) m += MODERN_NUMBERS.hothead.morale
    if (hasModern(s, 'heavySleeper') && !s.home && o.bedsShort > 0) m += MODERN_NUMBERS.heavySleeperMorale
    if (hasModern(s, 'hoarder') && o.supplyDays < MODERN_NUMBERS.hoarder.under) m += MODERN_NUMBERS.hoarder.morale
  }
  return m
}

const num = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d)

/** Saved survivors (junk dropped or defaulted). */
export function loadSurvivors(raw: unknown): Survivor[] {
  if (!Array.isArray(raw)) return []
  const base = loadPeople(raw)
  return raw.slice(0, 100).map((x, i) => {
    const o = (x && typeof x === 'object' ? x : {}) as Partial<Survivor>
    const standingXp = num(o.standingXp, 0, 0, 1e6)
    return {
      ...base[i]!,
      job: JOB_IDS.includes(o.job as JobId) ? (o.job as JobId) : 'idle',
      standingXp, standing: standingFor(standingXp),
      morale: num(o.morale, 0, -100, 100), injured: num(o.injured, 0, 0, 100), infected: num(o.infected, 0, 0, 1),
      health: num(o.health, 100, 0, 100),
      home: typeof o.home === 'string' ? o.home.slice(0, 40) : null,
      modern: Array.isArray(o.modern) ? o.modern.filter((t): t is ModernTraitId => MODERN_TRAIT_IDS.includes(t as ModernTraitId)).slice(0, 2) : [],
      ...(PILLAR_PERK_IDS.includes(o.perk as PillarPerk) && standingXp >= STANDING.pillar ? { perk: o.perk as PillarPerk } : {}),
    }
  })
}
