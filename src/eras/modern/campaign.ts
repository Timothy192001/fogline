// Genre C17 (pure): the Holdfast campaign. One save holds everything; dawn() runs a day (buildings, research,
// outposts, morale, the colony tick); swarms are held or not; the campaign is won on day 30's final swarm or lost
// when the Command Desk falls or everyone is dead. Saved in fogline.holdfast.v1 through src/genre/save.ts.
import { seeded } from '../../director/director.ts'
import type { SlotSpec } from '../../genre/save.ts'
import { OMEN_CARDS, drawOmens, combine, type FullEffect } from '../../director/omens.ts'
import { newColony, dayTick, SUPPLIES, type Colony, type Supply } from './colony.ts'
import { rollSurvivor, loadSurvivors, gainStanding, STANDING } from './people.ts'
import { Morale, moraleEffects, MORALE, type Timed } from './morale.ts'
import { applyBuildings, moraleFacts, spendBuildPoints, buildingFacts, buildingDay, BUILDING_IDS, type Placed } from './buildings.ts'
import { newResearch, loadResearch, addPoints, pointsPerDay, type ResearchState, type LeaderId, LEADER_IDS, DEMOTE } from './research.ts'
import { placeNests, outpostYield, nestsLeft, BLOCK_IDS, type Nest, type BlockId } from './outposts.ts'
import { swarmCalendar, HOLDFAST_DIFFICULTY, HOLD, holdfastFallen, ONSLAUGHT, SWARMS, type Difficulty, type Swarm } from './swarms.ts'
import { RECRUIT } from './recruits.ts'
import { newKit, loadKit, giveGun, MAX_THROWN, type Kit } from './kit.ts'
import { modernGun, type ModernGunId } from './arms.ts'
import { RESEARCH, RESEARCH_IDS } from './research.ts'
import type { WallTier } from './walls.ts'

export interface HoldfastSave {
  seed: number
  difficulty: Difficulty
  /** Rolls used so far (the seeded random is replayed this far on load, so a reload gives the same future). */
  rolls: number
  colony: Colony
  placed: Placed[]
  morale: Timed[]
  research: ResearchState
  outposts: BlockId[]
  nests: Nest[]
  searched: string[]
  leader: { name: string; role: LeaderId } | null
  swarmsHeld: number
  deskHp: number
  over: null | 'won' | 'lost'
  /** Survivors lost by name, for the end screen (the colony keeps the cause). */
  saved: string[]
  /** C14: the guns, melee weapon, thrown things and knives you carry. */
  kit: Kit
  /** C16: demoted leaders sulking (their morale comes back when the days run out). */
  sulks: { name: string; daysLeft: number }[]
  /** C17: the yard's wall segments by id (tier, hp, floodlight); empty = the starting fence. */
  walls: SavedWall[]
  /** C17: tonight's omens (ids), dealt at dawn. */
  omens: string[]
  /** The day the campaign was started on (the card's "Start on day"; 1 or missing = from the beginning). Later
   *  starts bring a swarm every night (swarms.ts ONSLAUGHT). */
  startDay?: number
}

export interface SavedWall { id: number; tier: string; hp: number; max: number; light: boolean }

/** Tim: the Director's omen cards Holdfast deals at dawn for the night ahead (the ones it honours: swarm size,
 *  the dead's speed, gun jams, loot). Add an id here only once Holdfast reads that card's effect. */
export const HOLDFAST_OMEN_IDS = ['hungry', 'badpowder', 'bloodmoon', 'scattered']

/** Deal the omens for night `day` (seeded by the campaign, so a reload deals the same). */
export function dealOmens(seed: number, day: number): string[] {
  return drawOmens(day, seed, [], OMEN_CARDS.filter((c) => HOLDFAST_OMEN_IDS.includes(c.id))).map((c) => c.id)
}

/** Tonight's omens as one effect (all 1 when none). */
export function omenEffect(s: HoldfastSave): FullEffect { return combine(OMEN_CARDS.filter((c) => s.omens.includes(c.id))) }

/** A counting random, so the save can record how far along the seed it is. */
export class Rolls {
  n = 0
  private r: () => number
  constructor(seed: number, skip = 0) { this.r = seeded(seed); for (let i = 0; i < skip; i++) this.r(); this.n = skip }
  next = (): number => { this.n++; return this.r() }
}

/** Tim: the heavy guns. Each arrives at dawn on its day (a military supply drop), in any campaign; a late start
 *  carries every one whose day has come. */
export const ARMS_BY_DAY: { day: number; gun: ModernGunId }[] = [
  { day: 10, gun: 'battle' },
  { day: 12, gun: 'lmg' },
  { day: 14, gun: 'flamer' },
]

/** Tim: what a campaign started on a later day already has (as if you had held out to that day). Stock: base + per
 *  day. guns: on hand from that day. research: every project of a tier done from that day. walls: the yard's walls
 *  are this tier from that day (floodlights too from lightsFrom). */
export const LATE_START = {
  peoplePerDay: 0.5, maxPeople: 14,
  /** Standing xp each survivor has per day survived (Resident at 100, Pillar at 300). */
  xpPerDay: 22,
  stock: { food: [12, 3], medicine: [4, 1], ammo: [60, 20], materials: [20, 4], fuel: [6, 1.5] } as Record<Supply, [number, number]>,
  guns: [{ day: 2, guns: ['revolver', 'pump'] }, { day: 4, guns: ['lever', 'hunting'] }, { day: 6, guns: ['carbine', 'smg'] }] as { day: number; guns: ModernGunId[] }[],
  melee: [{ day: 4, melee: 'machete' }, { day: 8, melee: 'axe' }] as { day: number; melee: Kit['melee'] }[],
  research: { 1: 4, 2: 9, 3: 15 } as Record<1 | 2 | 3, number>,
  walls: [{ day: 6, tier: 'sandbag' }, { day: 12, tier: 'barrier' }, { day: 20, tier: 'concrete' }] as { day: number; tier: WallTier }[],
  lightsFrom: 10,
}

/** The wall tier the yard starts with on a late start (null = the starting fence). */
export function lateWallTier(day: number): WallTier | null {
  let t: WallTier | null = null
  for (const w of LATE_START.walls) if (day >= w.day) t = w.tier
  return t
}

export function newCampaign(seed: number, difficulty: Difficulty = 'hard', startDay = 1): HoldfastSave {
  const r = new Rolls(seed)
  const you = rollSurvivor(r.next)
  you.name = 'You'
  const people = [you]
  const day = Math.max(1, Math.min(ONSLAUGHT.maxStartDay, Math.floor(startDay)))
  const extra = day > 1 ? Math.min(LATE_START.maxPeople - 1 - RECRUIT.startWith, Math.round(day * LATE_START.peoplePerDay)) : 0
  for (let i = 0; i < RECRUIT.startWith + extra; i++) people.push(rollSurvivor(r.next, people.map((p) => p.name)))
  const nests = placeNests(r.next)
  const s: HoldfastSave = {
    seed, difficulty, rolls: r.n, colony: newColony(people), placed: [], morale: [], research: newResearch(), outposts: [], nests, searched: [],
    leader: null, swarmsHeld: 0, deskHp: HOLD.commandDeskHp, over: null, saved: [], kit: newKit(), sulks: [], walls: [], omens: dealOmens(seed, 1),
  }
  if (day > 1) startLate(s, day, r)
  s.rolls = r.n
  return s
}

/** Set a new campaign up as if it had held out to `day`: people with standing, full stores, research, guns. */
function startLate(s: HoldfastSave, day: number, r: Rolls): void {
  const c = s.colony
  s.startDay = day
  c.day = day
  for (const p of c.people) gainStanding(p, Math.round(LATE_START.xpPerDay * day * (0.6 + 0.8 * r.next())), r.next)
  for (const k of SUPPLIES) { const [a, b] = LATE_START.stock[k]; c.stock[k] = Math.round(a + b * day) }
  s.research.done = RESEARCH_IDS.filter((id) => day >= LATE_START.research[RESEARCH[id].tier])
  const k = s.kit
  for (const g of LATE_START.guns) if (day >= g.day) for (const id of g.guns) giveGun(k, id)
  for (const a of ARMS_BY_DAY) if (day >= a.day) giveGun(k, a.gun)
  for (const m of LATE_START.melee) if (day >= m.day) k.melee = m.melee
  k.thrown = { pipebomb: Math.min(MAX_THROWN, Math.floor(day / 3)), molotov: Math.min(MAX_THROWN, Math.floor(day / 3)), lure: 2 }
  k.knives = 3
  // the heaviest gun to hand first; the swap button goes down the list
  const order: ModernGunId[] = ['lmg', 'battle', 'flamer', 'carbine', 'smg', 'pump', 'hunting', 'lever', 'revolver', 'pistol', 'nailgun']
  k.guns = order.filter((g) => k.guns.includes(g))
  // the swarms you would have held by now (normal calendar), for the end screen
  s.swarmsHeld = SWARMS.schedule.filter((d) => d < day).length
  s.omens = dealOmens(s.seed, day)
}

/** The heavy guns that arrive on `day` (ARMS_BY_DAY), given to the kit; returns the report lines. */
export function armsDrop(s: HoldfastSave, day: number): string[] {
  const out: string[] = []
  for (const a of ARMS_BY_DAY) if (a.day === day && giveGun(s.kit, a.gun)) out.push(`A military supply drop came down by the gate: a ${modernGun(a.gun).name.replace(/^./, (c) => c.toLowerCase())} is yours`)
  return out
}

export function calendarOf(s: HoldfastSave): Swarm[] {
  return swarmCalendar(seeded(s.seed * 7919 + 1), { difficulty: s.difficulty, hoursEarlier: buildingFacts(s.placed).radio ? 4 : 0, nestsDestroyed: s.nests.filter((n) => n.dead).length, startDay: s.startDay })
}

/** Dawn: a day passes. Returns the report lines. */
export function dawn(s: HoldfastSave): string[] {
  if (s.over) return []
  const r = new Rolls(s.seed, s.rolls)
  const c = s.colony
  const morale = new Morale(); morale.timed = s.morale
  const f = buildingFacts(s.placed)
  applyBuildings(c, s.placed)
  const hotheads = c.people.filter((p) => p.modern.includes('hothead')).length
  const facts = moraleFacts(c, s.placed, { pillarLeader: !!s.leader, hotheads })
  c.morale = morale.value(facts)
  const fx = moraleEffects(c.morale, r.next)
  const d = HOLDFAST_DIFFICULTY[s.difficulty]
  const report: string[] = []
  // outposts give their share
  const y = outpostYield(s.outposts)
  for (const [k, v] of Object.entries(y.stock) as [Supply, number][]) c.stock[k] += v
  const bd = buildingDay(c, s.placed, { research: s.research.done })
  const report0 = dayTick(c, r.next, { ...bd.mods, upkeepMul: d.upkeepMul * fx.upkeepMul, xpMul: fx.xpMul * bd.xpMul })
  c.repairPts += bd.repairPts
  // G4: the Command Desk is patched up (a little each dawn, more with the Workshop's and mechanics' repair points)
  s.deskHp = Math.min(HOLD.commandDeskHp, s.deskHp + HOLD.deskMendPerDay + c.repairPts * HOLD.deskPerRepairPt)
  c.repairPts = 0
  report.push(...report0, ...bd.report, ...armsDrop(s, c.day))
  for (const line of report0) if (/did not come back|turned|starved|died/.test(line)) morale.add('death', line)
  // builders and research
  const built = spendBuildPoints(s.placed, c.buildPts * fx.buildMul)
  c.buildPts = 0
  for (const b of built.finished) report.push(`Finished: ${b}`)
  const pts = pointsPerDay({ researchers: 0, schools: s.outposts.filter((o) => o === 'school').length, hasBench: f.research }) + (f.research ? c.researchPts : 0)
  c.researchPts = 0
  const done = addPoints(s.research, pts)
  if (done) report.push(`Research finished: ${done}`)
  // morale events
  if (fx.fight && c.people.length >= 2) { morale.add('fight', 'A fight broke out'); const a = c.people[Math.floor(r.next() * c.people.length)]; a.injured = Math.min(100, a.injured + MORALE.fightInjury); report.push(`A fight broke out; ${a.name} was hurt`) }
  if (fx.leave && c.people.length > 1) {
    const who = c.people.filter((p) => p.name !== 'You')[Math.floor(r.next() * (c.people.length - 1))]
    if (who) {
      c.people = c.people.filter((p) => p !== who)
      for (let i = 0; i < MORALE.leaveTakes; i++) { const k = SUPPLIES[Math.floor(r.next() * SUPPLIES.length)]; c.stock[k] = Math.max(0, c.stock[k] - 1) }
      report.push(`${who.name} left in the night and took supplies`)
    }
  }
  morale.dayPassed()
  // C16: a demoted leader gets over it
  for (const k of s.sulks) if (--k.daysLeft <= 0) { const p = c.people.find((x) => x.name === k.name); if (p) p.morale = Math.min(100, p.morale - DEMOTE.morale) }
  s.sulks = s.sulks.filter((k) => k.daysLeft > 0)
  s.morale = morale.timed
  s.rolls = r.n
  s.omens = dealOmens(s.seed, c.day)
  if (!c.people.some((p) => p.name === 'You')) { s.over = 'lost'; report.push('You did not live to see the dawn') }
  else if (holdfastFallen({ deskHp: s.deskHp, alive: c.people.length })) s.over = 'lost'
  return report
}

/** A swarm night ended. `held`: the Command Desk stood. `fighters`: names who fought (standing for each). */
export function swarmOver(s: HoldfastSave, swarm: Swarm, held: boolean, fighters: string[] = [], deskHp = s.deskHp): string[] {
  s.deskHp = deskHp
  if (!held || holdfastFallen({ deskHp: s.deskHp, alive: s.colony.people.length })) { s.over = 'lost'; return ['The Holdfast fell'] }
  s.swarmsHeld++
  const m = new Morale(); m.timed = s.morale; m.add('swarmHeld', 'Held the swarm'); s.morale = m.timed
  const r = new Rolls(s.seed, s.rolls)
  for (const p of s.colony.people) if (fighters.includes(p.name)) gainStanding(p, HOLD.standingPerFighter, r.next)
  s.rolls = r.n
  if (swarm.final) { s.over = 'won'; s.saved = s.colony.people.map((p) => p.name); return ['The last swarm broke on your walls. Ridgeway holds.'] }
  return [`Held swarm ${swarm.index + 1}`]
}

/** Make a Pillar the leader (or nobody). Demoting the old one costs their morale. */
export function setLeader(s: HoldfastSave, name: string | null, role: LeaderId | null): boolean {
  if (name !== null) {
    const p = s.colony.people.find((x) => x.name === name)
    if (!p || p.standingXp < STANDING.pillar || !role) return false
  }
  if (s.leader && s.leader.name !== name) {
    const old = s.colony.people.find((x) => x.name === s.leader!.name)
    if (old) { old.morale = Math.max(-100, old.morale + DEMOTE.morale); s.sulks.push({ name: old.name, daysLeft: DEMOTE.days }) }
  }
  s.leader = name && role ? { name, role } : null
  return true
}

/** Debug (?debug key): skip to the next dawn without a fight. */
export function skipDay(s: HoldfastSave): string[] { return dawn(s) }

/** The end screen's facts. */
export function epitaph(s: HoldfastSave): { daysHeld: number; saved: string[]; lost: string[]; nests: number; swarms: number; line: string } {
  const lost = s.colony.dead.map((d) => `${d.name} (${d.cause}, day ${d.day})`)
  const line = s.over === 'won'
    ? 'They came thirty days running, and the lights on Ridgeway never went out.'
    : s.swarmsHeld > 3 ? 'Ridgeway held longer than anyone had a right to expect.' : 'The yard is quiet now. Someone else will find the gate open.'
  return { daysHeld: s.colony.day - 1, saved: s.over === 'won' ? s.saved : s.colony.people.map((p) => p.name), lost, nests: s.nests.filter((n) => n.dead).length, swarms: s.swarmsHeld, line }
}

// ---- save ----
const isNum = (v: unknown): v is number => typeof v === 'number' && isFinite(v)

export function readSave(raw: unknown): HoldfastSave | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Partial<HoldfastSave>
  if (!isNum(o.seed) || !o.colony || typeof o.colony !== 'object') return null
  const c0 = o.colony as Partial<Colony>
  const people = loadSurvivors(c0.people)
  if (!people.length) return null
  const colony = newColony(people)
  for (const k of SUPPLIES) colony.stock[k] = isNum(c0.stock?.[k]) ? Math.max(0, c0.stock![k]) : colony.stock[k]
  colony.day = isNum(c0.day) ? Math.max(1, Math.floor(c0.day)) : 1
  colony.power = !!c0.power
  colony.farms = isNum(c0.farms) ? c0.farms : 0
  colony.generators = isNum(c0.generators) ? c0.generators : 0
  colony.morale = isNum(c0.morale) ? c0.morale : 0
  for (const k of ['buildPts', 'researchPts', 'repairPts', 'nightDefence'] as const) colony[k] = isNum(c0[k]) ? c0[k]! : 0
  for (const k of SUPPLIES) colony.short[k] = isNum(c0.short?.[k]) ? c0.short![k] : 0
  colony.dead = Array.isArray(c0.dead) ? c0.dead.filter((d) => d && typeof d.name === 'string').map((d) => ({ name: d.name, cause: String(d.cause ?? ''), day: isNum(d.day) ? d.day : 0 })) : []
  const placed = Array.isArray(o.placed) ? o.placed.filter((p): p is Placed => !!p && BUILDING_IDS.includes(p.id) && isNum(p.x) && isNum(p.z)).map((p) => ({ id: p.id, x: p.x, z: p.z, rot: (p.rot === 1 ? 1 : 0) as 0 | 1, bpDone: isNum(p.bpDone) ? p.bpDone : 0, done: !!p.done })) : []
  const morale = Array.isArray(o.morale) ? o.morale.filter((t) => t && isNum(t.value) && isNum(t.daysLeft)).map((t) => ({ id: String(t.id), label: String(t.label), value: t.value, daysLeft: t.daysLeft })) : []
  const nests = Array.isArray(o.nests) ? o.nests.filter((n) => n && BLOCK_IDS.includes(n.block) && isNum(n.hp) && isNum(n.max)).map((n) => ({ block: n.block, hp: n.hp, max: n.max, bursts: isNum(n.bursts) ? n.bursts : 0, dead: !!n.dead })) : []
  const leader = o.leader && typeof o.leader.name === 'string' && LEADER_IDS.includes(o.leader.role) ? { name: o.leader.name, role: o.leader.role } : null
  return {
    seed: o.seed, difficulty: (o.difficulty && o.difficulty in HOLDFAST_DIFFICULTY ? o.difficulty : 'hard') as Difficulty,
    rolls: isNum(o.rolls) ? Math.max(0, Math.floor(o.rolls)) : 0, colony, placed, morale, research: loadResearch(o.research),
    outposts: Array.isArray(o.outposts) ? o.outposts.filter((b): b is BlockId => BLOCK_IDS.includes(b)) : [],
    nests, searched: Array.isArray(o.searched) ? o.searched.filter((x): x is string => typeof x === 'string') : [],
    leader, swarmsHeld: isNum(o.swarmsHeld) ? o.swarmsHeld : 0, deskHp: isNum(o.deskHp) ? o.deskHp : HOLD.commandDeskHp,
    over: o.over === 'won' || o.over === 'lost' ? o.over : null, saved: Array.isArray(o.saved) ? o.saved.filter((x): x is string => typeof x === 'string') : [],
    kit: loadKit(o.kit),
    walls: Array.isArray(o.walls) ? o.walls.filter((w) => w && isNum(w.id) && typeof w.tier === 'string' && isNum(w.hp) && isNum(w.max)).map((w) => ({ id: w.id, tier: w.tier, hp: Math.max(0, Math.min(w.hp, w.max)), max: w.max, light: !!w.light })) : [],
    omens: Array.isArray(o.omens) ? o.omens.filter((x): x is string => typeof x === 'string') : [],
    ...(isNum(o.startDay) && o.startDay > 1 ? { startDay: Math.min(ONSLAUGHT.maxStartDay, Math.floor(o.startDay)) } : {}),
    sulks: Array.isArray(o.sulks) ? o.sulks.filter((x) => x && typeof x.name === 'string' && isNum(x.daysLeft)).map((x) => ({ name: x.name, daysLeft: x.daysLeft })) : [],
  }
}

/** The slot spec for src/genre/save.ts (GenreSlot). */
export const HOLDFAST_SLOT: SlotSpec<HoldfastSave> = { id: 'holdfast', version: 1, read: readSave }

export { nestsLeft }
