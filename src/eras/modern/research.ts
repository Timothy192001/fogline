// Genre C15 (pure): Holdfast research. 12 nodes in 3 tiers; points come from researchers (10 a day each) and
// School outposts (+5). Plus C16: leaders, what they unlock, and the demotion penalty.
import { BUILDINGS, type BuildingId } from './buildings.ts'

export type ResearchId = 'power' | 'medicine1' | 'betterwalls' | 'gardening'
  | 'floodlights' | 'firearms' | 'radionet' | 'fortification'
  | 'antiviral' | 'turrets' | 'vehicles' | 'leader'

/** Tim: research nodes. cost in research points; tier 2 needs 2 of tier 1, tier 3 needs 2 of tier 2. */
export const RESEARCH: Record<ResearchId, { name: string; tier: 1 | 2 | 3; does: string }> = {
  power: { name: 'Power', tier: 1, does: 'generators light the yard; streetlights work' },
  medicine1: { name: 'Medicine I', tier: 1, does: 'the Infirmary heals x1.5' },
  betterwalls: { name: 'Better Walls', tier: 1, does: 'Barrier walls' },
  gardening: { name: 'Gardening', tier: 1, does: '+0.5 food a day per farmer' },
  floodlights: { name: 'Floodlights and UV', tier: 2, does: 'floodlights and the UV torch keep Nightrunners off' },
  firearms: { name: 'Firearms', tier: 2, does: 'carbine and SMG' },
  radionet: { name: 'Radio Network', tier: 2, does: 'Radio Mast; swarm warnings 4 hours sooner' },
  fortification: { name: 'Fortification', tier: 2, does: 'Concrete walls; gates twice as strong' },
  antiviral: { name: 'Antiviral', tier: 3, does: 'cures infection if treated within 1 day' },
  turrets: { name: 'Turrets', tier: 3, does: 'powered auto-turret (3M + 2 parts, 900 hp, uses ammo)' },
  vehicles: { name: 'Vehicles', tier: 3, does: 'a pickup that carries 3 rucksacks on runs' },
  leader: { name: 'Leader Project', tier: 3, does: "unlocks your leader's second building" },
}
export const RESEARCH_IDS = Object.keys(RESEARCH) as ResearchId[]
/** Tim: research costs and rates. */
export const RESEARCH_COST = { tierCost: { 1: 40, 2: 80, 3: 150 } as Record<1 | 2 | 3, number>, needFromTierBelow: 2, perResearcher: 10, perSchool: 5 }

export interface ResearchState { done: ResearchId[]; current: ResearchId | null; points: number }
export const newResearch = (): ResearchState => ({ done: [], current: null, points: 0 })

export function costOf(id: ResearchId): number { return RESEARCH_COST.tierCost[RESEARCH[id].tier] }

/** Can `id` be started now? */
export function canResearch(s: ResearchState, id: ResearchId): { ok: boolean; why?: string } {
  if (s.done.includes(id)) return { ok: false, why: 'already done' }
  const t = RESEARCH[id].tier
  if (t > 1) {
    const below = s.done.filter((d) => RESEARCH[d].tier === t - 1).length
    if (below < RESEARCH_COST.needFromTierBelow) return { ok: false, why: `needs ${RESEARCH_COST.needFromTierBelow} of tier ${t - 1}` }
  }
  return { ok: true }
}

export function startResearch(s: ResearchState, id: ResearchId): boolean {
  if (!canResearch(s, id).ok) return false
  if (s.current !== id) { s.current = id; s.points = 0 }
  return true
}

/** Points a day from the colony. */
export function pointsPerDay(o: { researchers: number; schools: number; hasBench: boolean; pointsMul?: number }): number {
  if (!o.hasBench) return 0
  return (o.researchers * RESEARCH_COST.perResearcher + o.schools * RESEARCH_COST.perSchool) * (o.pointsMul ?? 1)
}

/** Add points to the current node; returns the node finished (if any). Spare points are lost (one node at a time). */
export function addPoints(s: ResearchState, pts: number): ResearchId | null {
  if (!s.current || pts <= 0) return null
  s.points += pts
  if (s.points < costOf(s.current)) return null
  const done = s.current
  s.done.push(done); s.current = null; s.points = 0
  return done
}

export function loadResearch(raw: unknown): ResearchState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<ResearchState>
  const done = Array.isArray(r.done) ? r.done.filter((d): d is ResearchId => d in RESEARCH) : []
  const current = typeof r.current === 'string' && r.current in RESEARCH ? r.current as ResearchId : null
  return { done, current, points: typeof r.points === 'number' && r.points >= 0 ? r.points : 0 }
}

// ---- Leaders (C16) ----
export type LeaderId = 'foreman' | 'marshal' | 'broker' | 'warden'
/** Tim: the four leaders, their two buildings (the second needs the Leader Project), and the demotion penalty. */
export const LEADERS: Record<LeaderId, { name: string; buildings: [BuildingId, BuildingId] }> = {
  foreman: { name: 'Foreman', buildings: ['workshop2', 'sniperroost'] },
  marshal: { name: 'Marshal', buildings: ['trainingyard', 'fieldclinic'] },
  broker: { name: 'Broker', buildings: ['marketstall', 'greenhouse'] },
  warden: { name: 'Warden', buildings: ['armoury', 'barracks'] },
}
export const LEADER_IDS = Object.keys(LEADERS) as LeaderId[]
export const DEMOTE = { morale: -10, days: 2 }

/** Which buildings can be built now: leader buildings only for the colony's leader, and research gates. */
export function buildingAllowed(id: BuildingId, o: { leader: LeaderId | null; research: readonly string[]; power: boolean }): boolean {
  const b = BUILDINGS[id]
  if (b.needsLeader && b.needsLeader !== o.leader) return false
  if (b.needsResearch && !o.research.includes(b.needsResearch)) return false
  if (b.needsPower && !o.power) return false
  return true
}

/** Make someone leader: only a Pillar. Returns false if not allowed. */
export function canLead(standing: string): boolean { return standing === 'pillar' }
