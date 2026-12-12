// The squad as a community (Step 74, Last Stand): every man in the line is a person with a name and two traits that
// change things you can count (hits, nerve, healing, food, upkeep). The dead stay dead; a new man comes up the line
// only every few nights (or when rescued, Step 81). Hold the Line keeps the simple squad.
// Plain code: no three, no page.
import { newSkills, loadSkills, type Skills } from './skills.ts'

export type TraitId = 'steady' | 'jumpy' | 'strong' | 'cook' | 'miner' | 'medic' | 'sharp' | 'drinker'

/** Tim: change these. */
export const TRAITS: Record<TraitId, { name: string; does: string }> = {
  steady: { name: 'Steady', does: 'fog, the dark and Howlers shake him half as much' },
  jumpy: { name: 'Jumpy', does: 'fog, the dark and Howlers shake him 60% more' },
  strong: { name: 'Strong', does: 'takes a quarter less from each blow' },
  cook: { name: 'Good Cook', does: 'the section eats 10% less' },
  miner: { name: 'Ex-Miner', does: 'facilities use 20% fewer materials a day' },
  medic: { name: 'Medic', does: 'the wounded heal 10% more a day' },
  sharp: { name: 'Sharpshooter', does: 'hits 50% more often' },
  drinker: { name: 'Drinker', does: 'starts each night steadier (+15 nerve), but the section eats 2% more' },
}
export const TRAIT_IDS = Object.keys(TRAITS) as TraitId[]

/** Tim: change these. The numbers behind the traits, and how often a new man arrives. */
export const PEOPLE = {
  steadyMul: 0.5,
  jumpyMul: 1.6,
  strongHurt: 0.75,
  cookFood: 0.9,
  minerUpkeep: 0.8,
  medicHeal: 0.1,
  sharpHit: 1.5,
  drinkerNerve: 15,
  drinkerFood: 1.02,
  /** A squad man's nerve below this: he fires `shakenHit` as well. */
  shaken: 40,
  shakenHit: 0.6,
  /** A new man comes up the line every this many nights, if anyone's been lost. */
  newEvery: 2,
  /** Pairs that can't go together. */
  clash: [['steady', 'jumpy']] as [TraitId, TraitId][],
  names: ['Hale', 'Mercer', 'Okafor', 'Byrne', 'Novak', 'Lin', 'Ashdown', 'Pryce', 'Doyle', 'Tanner', 'Weir', 'Clegg', 'Fenn', 'Marsh', 'Rudd', 'Kemp',
    'Lowe', 'Vance', 'Gibbs', 'Holt', 'Sykes', 'Bell', 'Crane', 'Dunn', 'Hughes', 'Rowe', 'Penn', 'Quill', 'Abbot', 'Brand', 'Carver', 'Dale',
    'Ellis', 'Foyle', 'Garrow', 'Hart', 'Irwin', 'Jory', 'Keane', 'Lamb', 'Moss', 'Nash', 'Orme', 'Pike', 'Reid', 'Shaw', 'Toft', 'Ward'],
}

/** Step 75: `skills`: experience in each skill (skills.ts). */
export interface Person { name: string; traits: TraitId[]; nerve: number; skills: Skills; /** Step 78: bitten (0..1 to turning; absent: no) */ bitten?: number }

/** A new man (`r`: a random 0..1 source), not reusing a name in `taken`. */
export function rollPerson(r: () => number, taken: string[]): Person {
  const free = PEOPLE.names.filter((n) => !taken.includes(n))
  const pool = free.length ? free : PEOPLE.names
  const name = pool[Math.floor(r() * pool.length) % pool.length]!
  const a = TRAIT_IDS[Math.floor(r() * TRAIT_IDS.length) % TRAIT_IDS.length]!
  const ok = TRAIT_IDS.filter((t) => t !== a && !PEOPLE.clash.some(([x, y]) => (x === a && y === t) || (y === a && x === t)))
  const b = ok[Math.floor(r() * ok.length) % ok.length]!
  return { name, traits: [a, b], nerve: 75, skills: newSkills() }
}

/** A whole squad of `n`. */
export function rollSquad(n: number, r: () => number): Person[] {
  const out: Person[] = []
  for (let i = 0; i < n; i++) out.push(rollPerson(r, out.map((p) => p.name)))
  return out
}

export const has = (p: Person | undefined, t: TraitId): boolean => !!p && p.traits.includes(t)

/** What one man's traits do to him. */
export function manEffects(p: Person | undefined): { hitMul: number; hurtMul: number; badMul: number; dusk: number } {
  return {
    hitMul: has(p, 'sharp') ? PEOPLE.sharpHit : 1,
    hurtMul: has(p, 'strong') ? PEOPLE.strongHurt : 1,
    badMul: has(p, 'steady') ? PEOPLE.steadyMul : has(p, 'jumpy') ? PEOPLE.jumpyMul : 1,
    dusk: has(p, 'drinker') ? PEOPLE.drinkerNerve : 0,
  }
}

/** A shaken man's shots: worse. */
export function nerveHit(nerve: number): number { return nerve < PEOPLE.shaken ? PEOPLE.shakenHit : 1 }

/** What the living section's traits do for everyone (one of a trait is enough; drinkers each eat a little more). */
export function sectionEffects(alive: Person[]): { foodMul: number; upkeepMul: number; healAdd: number } {
  const any = (t: TraitId) => alive.some((p) => has(p, t))
  const drinkers = alive.filter((p) => has(p, 'drinker')).length
  return {
    foodMul: (any('cook') ? PEOPLE.cookFood : 1) * Math.pow(PEOPLE.drinkerFood, drinkers),
    upkeepMul: any('miner') ? PEOPLE.minerUpkeep : 1,
    healAdd: any('medic') ? PEOPLE.medicHeal : 0,
  }
}

/** Does a new man come up the line at this dawn (`night`: the night just over)? */
export function newManDue(night: number, lost: number): boolean { return lost > 0 && night > 0 && night % PEOPLE.newEvery === 0 }

/** A saved squad (junk dropped; a man with bad traits gets none). */
export function loadPeople(raw: unknown): Person[] {
  if (!Array.isArray(raw)) return []
  return raw.slice(0, 100).map((x) => {
    const o = (x && typeof x === 'object' ? x : {}) as Partial<Person>
    const traits = Array.isArray(o.traits) ? o.traits.filter((t): t is TraitId => TRAIT_IDS.includes(t as TraitId)).slice(0, 2) : []
    return { name: typeof o.name === 'string' && o.name ? o.name.slice(0, 24) : 'Private', traits, nerve: typeof o.nerve === 'number' && isFinite(o.nerve) ? Math.max(0, Math.min(100, o.nerve)) : 75, skills: loadSkills(o.skills), ...(typeof o.bitten === 'number' && o.bitten >= 0 && o.bitten < 1 ? { bitten: o.bitten } : {}) }
  })
}

/** Step 77: you are a man of the section too. Swap places with man `i` (you take his body, name, traits, skills and
 *  nerve; he takes your place in the line with yours). Returns the new line and the new you. */
export function swapWith(people: Person[], i: number, me: Person): { people: Person[]; me: Person } {
  const him = people[i]
  if (!him) return { people, me }
  const next = people.slice()
  next[i] = me
  return { people: next, me: him }
}

/** Step 77: who takes over when you fall: the living man nearest where you fell (`d`: each man's distance, Infinity for
 *  the dead); -1 when no one is left and the campaign is over. */
export function nextMan(d: number[]): number {
  let best = -1
  d.forEach((x, i) => { if (isFinite(x) && (best < 0 || x < d[best]!)) best = i })
  return best
}

/** Step 77: what your traits do to you: Sharpshooter steadies the aim (the sway x this). */
export const MY_SHARP_SWAY = 0.8
