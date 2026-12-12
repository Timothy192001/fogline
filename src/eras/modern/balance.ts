// Genre G4 (pure): a coarse model of a Holdfast campaign played by a "steady" player, for tools/genre/holdfast-sim.ts.
// The real swarm fight is a 3D fight; here it is counted in one-second steps: the dead step out of the dark, walk to
// the yard, claw the weakest wall piece on their side (or pile up and climb), walk in to the Command Desk and claw
// it; you, your guards and the turrets kill them at steady rates while the ammo lasts. Each dawn the steady player
// sets jobs, builds in a sensible order, upgrades walls and researches. The numbers it plays with are in STEADY.
// Plain code: no three, no page (plan rule R6).
import { seeded } from '../../director/director.ts'
import { newCampaign, dawn, swarmOver, calendarOf, Rolls, type HoldfastSave } from './campaign.ts'
import { BUILDINGS, buildingFacts, type BuildingId } from './buildings.ts'
import { WALLS, WALL_DAMAGE } from './walls.ts'
import { PILE, GUARDS, type Difficulty, type Swarm } from './swarms.ts'
import { SIEGE } from './siege.ts'
import { SWARM_RUN } from './swarms.ts'
import { TURRET } from './turrets.ts'
import { FIGHT } from './fight.ts'
import { startResearch, canResearch, type ResearchId } from './research.ts'
import { rollSurvivor, type JobId } from './people.ts'

/** Tim: how the sim's steady player plays (kills a second in a swarm, what they bring home a day, how often they
 *  find someone), and the swarm walk. Change these to ask "what if the player is better / worse". */
export const STEADY = {
  killsPerSecGun: 0.6, roundsPerKill: 2.5, killsPerSecMelee: 0.2,
  /** Players differ: each campaign's kill rates are scaled by 1 +- this (uniform). */
  skillSpread: 0.5,
  turretKillsPerSec: 0.8, turretRoundsPerKill: 4,
  /** What you bring home yourself each day (searching, the dead you loot). */
  lootPerDay: { food: 1.2, medicine: 0.4, ammo: 1, materials: 2.5, fuel: 0.4 },
  /** A day's chance you find someone hiding or the radio answers; most people the steady player keeps. */
  recruitPerDay: 0.22, maxPeople: 10,
  /** Seconds from stepping out of the dark to the wall, and from a gap to the desk. */
  walkToWallSec: 25, walkToDeskSec: 12,
  /** Of the dead at a wall, how many claw the same weakest piece (the rest crowd behind). */
  clawAtOnce: 8,
  /** How many cross a gap, or an open pile, a second. */
  gapPerSec: 2.5, pilePerSec: 1,
  /** Swarm seconds with this many dead inside the yard that cost someone an injury. */
  insideHurtAt: 8, hurtEverySec: 20, hurtInjury: 30,
  /** The steady build order (each once, when the materials are there and it is allowed). */
  buildOrder: ['garden', 'raintanks', 'bunkhouse', 'workshop', 'generator', 'storage', 'watchtower', 'bench', 'kitchen', 'turret', 'infirmary', 'turret', 'bunkhouse'] as BuildingId[],
  research: ['power', 'betterwalls', 'gardening', 'firearms', 'fortification', 'turrets'] as ResearchId[],
}

export interface SimWall { tier: keyof typeof WALLS.tiers | 'gate'; hp: number; max: number }
export interface SimState { save: HoldfastSave; walls: Record<string, SimWall[]>; skill: number }

const SIDE_SEGS = { N: 10, S: 10, E: 8, W: 8 } as Record<string, number>

export function newSim(seed: number, difficulty: Difficulty): SimState {
  const save = newCampaign(seed, difficulty)
  const walls: Record<string, SimWall[]> = {}
  for (const [side, n] of Object.entries(SIDE_SEGS)) walls[side] = Array.from({ length: n }, (_, i) => side === 'S' && i === Math.floor(n / 2) ? { tier: 'gate' as const, hp: WALLS.gate.hp, max: WALLS.gate.hp } : { tier: 'fence' as const, hp: WALLS.tiers.fence.hp, max: WALLS.tiers.fence.hp })
  return { save, walls, skill: 1 + (seeded(seed * 977 + 3)() * 2 - 1) * STEADY.skillSpread }
}

/** The steady player's morning: jobs, building, walls, research, what they bring home. */
export function steadyDay(st: SimState, r: () => number): void {
  const s = st.save, c = s.colony, f = buildingFacts(s.placed)
  // you bring things home; now and then someone joins
  for (const [k, v] of Object.entries(STEADY.lootPerDay) as [keyof typeof STEADY.lootPerDay, number][]) c.stock[k] += v
  if (c.people.length < STEADY.maxPeople && r() < STEADY.recruitPerDay) c.people.push(rollSurvivor(r, c.people.map((p) => p.name)))
  // jobs: farmers for the farms, a medic if hurt, a builder, a researcher with a bench, guards from 5, the rest scavenge
  const others = c.people.filter((p) => p.name !== 'You')
  const want: JobId[] = []
  const farmersNeeded = Math.ceil(Math.max(0, c.people.length - STEADY.lootPerDay.food) / 1.5)
  for (let i = 0; i < Math.min(2 * f.farms, others.length, farmersNeeded); i++) want.push('farmer')
  if (c.people.some((p) => p.injured > 30) && others.length > want.length) want.push('medic')
  if (s.placed.some((p) => !p.done)) want.push('builder')
  if (f.research && c.power) want.push('researcher')
  while (want.length < others.length) want.push(others.length >= 3 && want.filter((j) => j === 'guard').length < Math.floor(others.length / 3) ? 'guard' : 'scavenger')
  others.forEach((p, i) => { p.job = want[i] ?? 'scavenger' })
  const me = c.people.find((p) => p.name === 'You'); if (me) me.job = s.placed.some((p) => !p.done) ? 'builder' : 'scavenger'
  // build in order
  const have = (id: BuildingId) => s.placed.filter((p) => p.id === id).length
  const wanted = new Map<BuildingId, number>()
  for (const id of STEADY.buildOrder) {
    wanted.set(id, (wanted.get(id) ?? 0) + 1)
    if (have(id) >= wanted.get(id)!) continue
    const b = BUILDINGS[id]
    if (b.needsPower && !c.power) break
    if (b.needsResearch && !s.research.done.includes(b.needsResearch as ResearchId)) continue
    if (c.stock.materials < b.materials + 2 || c.stock.medicine < (b.medicine ?? 0)) break
    c.stock.materials -= b.materials; c.stock.medicine -= b.medicine ?? 0
    s.placed.push({ id, x: 0, z: 0, rot: 0, bpDone: 0, done: false })
    break
  }
  // walls: spare materials go into the weakest piece (sandbags, then barrier / concrete when unlocked)
  const order: (keyof typeof WALLS.tiers)[] = ['fence', 'sandbag', 'barrier', 'concrete']
  const ok = (t: keyof typeof WALLS.tiers) => { const w = WALLS.tiers[t]; return (!w.needsBuilding || s.placed.some((p) => p.id === w.needsBuilding && p.done)) && (!w.needsResearch || s.research.done.includes(w.needsResearch as ResearchId)) }
  for (let guard = 0; guard < 20 && c.stock.materials > 8; guard++) {
    let best: SimWall | null = null
    for (const ws of Object.values(st.walls)) for (const w of ws) if (w.tier !== 'gate' && (!best || w.max < best.max)) best = w
    if (!best || best.tier === 'gate') break
    const next = order[order.indexOf(best.tier) + 1]
    if (!next || !ok(next)) break
    const cost = WALLS.tiers[next].materials
    if (c.stock.materials - cost < 8) break
    c.stock.materials -= cost; best.tier = next; best.hp = best.max = WALLS.tiers[next].hp
  }
  // repairs: mechanics' points and spare materials mend what the last swarm broke
  for (const ws of Object.values(st.walls)) for (const w of ws) w.hp = w.max
  // research
  if (!s.research.current) for (const id of STEADY.research) if (canResearch(s.research, id).ok) { startResearch(s.research, id); break }
  if (s.research.done.includes('fortification')) for (const ws of Object.values(st.walls)) for (const w of ws) if (w.tier === 'gate' && w.max < WALLS.gate.hp * WALLS.gate.fortifiedMul) w.hp = w.max = WALLS.gate.hp * WALLS.gate.fortifiedMul
}

export interface SwarmResult { held: boolean; deskHp: number; seconds: number; ammoUsed: number; hurt: number }

/** One swarm night, counted in one-second steps. */
export function simSwarm(st: SimState, sw: Swarm, r: () => number): SwarmResult {
  const s = st.save, c = s.colony
  const guards = c.people.filter((p) => p.job === 'guard' && p.injured < 60).length
  const turrets = c.power ? s.placed.filter((p) => p.id === 'turret' && p.done).length : 0
  let queue = sw.size, carry = 0, desk = s.deskHp, ammoUsed = 0, hurt = 0, insideT = 0
  const walking: number[] = [] // seconds left to the wall
  const atWall: Record<string, number> = {}
  const piles: Record<string, { press: number; open: number }> = {}
  let goingIn: number[] = [], inside = 0
  const sides = sw.sides
  const alive = () => walking.length + Object.values(atWall).reduce((a, b) => a + b, 0) + goingIn.length + inside
  let t = 0
  for (; t < 3600; t++) {
    // they step out of the dark
    carry += SWARM_RUN.releasePerSec
    while (carry >= 1 && queue > 0 && alive() < SWARM_RUN.maxAlive) { carry--; queue--; walking.push(STEADY.walkToWallSec) }
    if (carry > 3) carry = 3
    for (let i = walking.length - 1; i >= 0; i--) if (--walking[i] <= 0) { walking.splice(i, 1); const sd = sides[Math.floor(r() * sides.length)]; atWall[sd] = (atWall[sd] ?? 0) + 1 }
    // at the walls: claw the weakest piece, pile up, or pour through a gap
    for (const sd of Object.keys(atWall)) {
      const n = atWall[sd]; if (n <= 0) continue
      const ws = st.walls[sd]
      const gap = ws.some((w) => w.hp <= 0)
      const pile = piles[sd] ??= { press: 0, open: 0 }
      let cross = 0
      if (gap) cross = Math.min(n, STEADY.gapPerSec)
      else {
        const weakest = ws.reduce((a, b) => (b.hp < a.hp ? b : a))
        weakest.hp = Math.max(0, weakest.hp - Math.min(n, STEADY.clawAtOnce) * WALL_DAMAGE.walker)
        if (n >= PILE.press) { pile.press++; if (pile.press >= PILE.pressSec) pile.open = PILE.openSec } else pile.press = 0
        if (pile.open > 0) { pile.open--; cross = Math.min(n, STEADY.pilePerSec) }
      }
      atWall[sd] -= cross
      for (let i = 0; i < cross; i++) goingIn.push(STEADY.walkToDeskSec)
    }
    goingIn = goingIn.map((x) => x - 1)
    inside += goingIn.filter((x) => x <= 0).length
    goingIn = goingIn.filter((x) => x > 0)
    // the desk
    desk -= inside * WALL_DAMAGE.walker * SIEGE.deskMul
    if (desk <= 0) return { held: false, deskHp: 0, seconds: t, ammoUsed, hurt }
    if (inside + goingIn.length >= STEADY.insideHurtAt && ++insideT % STEADY.hurtEverySec === 0) hurt++
    // the killing: you go for the nearest to the desk; guards and turrets too
    const gun = c.stock.ammo * FIGHT.roundsPerAmmo >= STEADY.roundsPerKill
    let kills = (gun ? STEADY.killsPerSecGun : STEADY.killsPerSecMelee) * st.skill
    if (guards && c.stock.ammo * FIGHT.roundsPerAmmo >= GUARDS.roundsPerKill) { kills += guards * GUARDS.killsPerSec; c.stock.ammo = Math.max(0, c.stock.ammo - guards * GUARDS.killsPerSec * GUARDS.roundsPerKill / FIGHT.roundsPerAmmo) }
    if (gun) { const used = STEADY.killsPerSecGun * st.skill * STEADY.roundsPerKill / FIGHT.roundsPerAmmo; c.stock.ammo = Math.max(0, c.stock.ammo - used); ammoUsed += used }
    if (turrets && c.stock.ammo > 0) { kills += turrets * STEADY.turretKillsPerSec; const used = turrets * STEADY.turretKillsPerSec * STEADY.turretRoundsPerKill / TURRET.roundsPerAmmo; c.stock.ammo = Math.max(0, c.stock.ammo - used) }
    let k = Math.floor(kills) + (r() < kills % 1 ? 1 : 0)
    while (k-- > 0) {
      if (inside > 0) inside--
      else if (goingIn.length) goingIn.shift()
      else { const sd = Object.keys(atWall).find((x) => atWall[x] > 0); if (sd) atWall[sd]--; else if (walking.length) walking.shift(); else break }
    }
    if (queue <= 0 && alive() === 0) break
  }
  return { held: true, deskHp: desk, seconds: t, ammoUsed, hurt }
}

export interface CampaignResult { won: boolean; day: number; swarmsHeld: number; people: number; cause: string }

/** A whole campaign: each day the steady morning, a swarm night when one is due, then dawn. */
export function simCampaign(seed: number, difficulty: Difficulty): CampaignResult {
  const st = newSim(seed, difficulty), s = st.save
  const r = new Rolls(seed * 31 + 7).next
  const cal = calendarOf(s)
  let cause = ''
  for (let guard = 0; guard < 40 && !s.over; guard++) {
    steadyDay(st, r)
    const sw = cal.find((w) => w.day === s.colony.day)
    if (sw) {
      const res = simSwarm(st, sw, r)
      for (let i = 0; i < res.hurt; i++) { const p = s.colony.people[Math.floor(r() * s.colony.people.length)]; if (p) p.injured = Math.min(100, p.injured + STEADY.hurtInjury) }
      swarmOver(s, sw, res.held, s.colony.people.map((p) => p.name), Math.max(0, res.deskHp))
      if (!res.held) { cause = `swarm ${sw.index + 1} (${sw.size}) broke the desk`; break }
      if (s.over) break
    }
    dawn(s)
    if (s.over === 'lost') cause = s.colony.people.some((p) => p.name === 'You') ? 'everyone died' : 'you died'
  }
  return { won: s.over === 'won', day: s.colony.day, swarmsHeld: s.swarmsHeld, people: s.colony.people.length, cause }
}
