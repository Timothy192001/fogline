// Genre C12 (pure): the swarm at the walls. The yard's fence is a ring of 4 m wall segments (walls.ts: fence ->
// sandbags -> barrier -> concrete, and the gate, which opens for you but not for them). The dead of a swarm walk at
// the Holdfast, pick the weakest segment within 20 m and claw it down; a broken segment is a gap they pour through to
// the shop door and the Command Desk. Twelve pressing one segment for 6 s heap into a pile runners climb (swarms.ts
// PILE). A zombie at a Bunkhouse door at night turns the sleepers (BUNK_INFECT). Plain code (plan rule R6).
import { makeSegment, pickWeakest, claw, WALLS, WALL_DAMAGE, tierUnlocked, repairCost, type Segment, type WallTier } from './walls.ts'
import { newPile, stepPile, pileKill, sleepersTurned, type Pile } from './swarms.ts'
import { alive, type Dead } from './deadsim.ts'
import { BUILDINGS, footprint, type Placed } from './buildings.ts'
import type { DeadId } from './dead.ts'

/** Tim: the yard walls' look and reach. height per tier (m); how close a zombie claws from; the desk's reach. */
export const SIEGE = {
  height: { fence: 2.2, sandbag: 1.5, barrier: 2.1, concrete: 2.7, gate: 2.2 } as Record<WallTier | 'gate', number>,
  thick: 0.3, clawM: 1.1, deskM: 1.9, doorM: 1.6, gateHalf: 2, pileM: 3,
  /** The desk is heavy steel: each zombie does this share of its wall damage to it. */
  deskMul: 0.3, // G4 balance (was 0.5)
}

export interface WallSeg extends Segment {
  x0: number; x1: number; z0: number; z1: number
  /** Outward normal (away from the yard). */
  nx: number; nz: number
  /** A floodlight stands on it (C13). */
  light?: boolean
}

type Rect = { x0: number; x1: number; z0: number; z1: number }

/** The yard's ring of segments: each side cut into pieces of at most WALLS.segment m; a gate in the south side. */
export function yardWalls(yard: Rect, gate: { x: number; z: number }): WallSeg[] {
  const out: WallSeg[] = []
  const L = WALLS.segment, t = SIEGE.thick / 2
  let id = 0
  const run = (a: number, b: number, fixed: number, horiz: boolean, nx: number, nz: number) => {
    const n = Math.max(1, Math.ceil((b - a) / L - 1e-9)), step = (b - a) / n
    for (let i = 0; i < n; i++) {
      const s = a + i * step, e = s + step, c = (s + e) / 2
      const seg = makeSegment(id++, 'fence', horiz ? c : fixed, horiz ? fixed : c)
      out.push({ ...seg, x0: horiz ? s : fixed - t, x1: horiz ? e : fixed + t, z0: horiz ? fixed - t : s, z1: horiz ? fixed + t : e, nx, nz })
    }
  }
  const g0 = gate.x - SIEGE.gateHalf, g1 = gate.x + SIEGE.gateHalf
  run(yard.x0, yard.x1, yard.z0, true, 0, -1)
  run(yard.z0, yard.z1, yard.x0, false, -1, 0)
  run(yard.z0, yard.z1, yard.x1, false, 1, 0)
  run(yard.x0, g0, yard.z1, true, 0, 1)
  run(g1, yard.x1, yard.z1, true, 0, 1)
  const gs = makeSegment(id++, 'gate', gate.x, yard.z1)
  out.push({ ...gs, x0: g0, x1: g1, z0: yard.z1 - t, z1: yard.z1 + t, nx: 0, nz: 1 })
  return out
}

/** Colliders for the standing segments. The gate opens for you (`forDead` false leaves it out); gaps are open to all. */
export function wallBoxes(segs: readonly WallSeg[], forDead: boolean): { minX: number; maxX: number; minZ: number; maxZ: number; top: number }[] {
  return segs.filter((s) => s.hp > 0 && (forDead || s.tier !== 'gate')).map((s) => ({ minX: s.x0, maxX: s.x1, minZ: s.z0, maxZ: s.z1, top: SIEGE.height[s.tier] }))
}

export const TIER_ORDER: WallTier[] = ['fence', 'sandbag', 'barrier', 'concrete']
/** The next tier up from a segment's, or null. */
export function nextTier(s: Segment): WallTier | null {
  if (s.tier === 'gate') return null
  return TIER_ORDER[TIER_ORDER.indexOf(s.tier) + 1] ?? null
}

/** Upgrade a segment (pays the new tier's materials; it comes back at full health). */
export function upgradeWall(s: Segment, stock: { materials: number }, unlock: { buildings: string[]; research: string[] }): { ok: boolean; why: string } {
  const t = nextTier(s)
  if (!t) return { ok: false, why: s.tier === 'gate' ? 'the gate is as strong as it gets' : 'already concrete' }
  if (!tierUnlocked(t, unlock)) return { ok: false, why: `${WALLS.tiers[t].name} needs ${WALLS.tiers[t].needsBuilding ? 'a Workshop' : 'research (Fortification)'}` }
  const m = WALLS.tiers[t].materials
  if (stock.materials < m) return { ok: false, why: `needs ${m} materials` }
  stock.materials -= m
  s.tier = t; s.max = WALLS.tiers[t].hp; s.hp = s.max
  return { ok: true, why: '' }
}

/** Repair a segment fully (or rebuild a broken one) for its share of the materials. */
export function repairWall(s: Segment, stock: { materials: number }): { ok: boolean; why: string; cost: number } {
  if (s.hp >= s.max) return { ok: false, why: 'not damaged', cost: 0 }
  const cost = repairCost(s)
  if (stock.materials < cost) return { ok: false, why: `needs ${cost} materials`, cost }
  stock.materials = Math.round((stock.materials - cost) * 100) / 100
  s.hp = s.max
  return { ok: true, why: '', cost }
}

/** How a kind claws (walls.ts has walker / runner / brute numbers). */
export function clawKind(k: DeadId): 'walker' | 'runner' | 'brute' {
  return k === 'runner' || k === 'nightrunner' || k === 'listener' ? 'runner' : k === 'armoured' || k === 'bulwark' ? 'brute' : 'walker'
}

export interface Siege {
  segs: WallSeg[]
  piles: Map<number, Pile>
  deskHp: number
  desk: { x: number; z: number }
  /** Just outside the shop door (the dead go here, then to the desk). */
  door: { x: number; z: number }
  yard: Rect
  /** The shop (the room with the desk): inside it they go straight for the desk. */
  shop: Rect | null
}

export function newSiege(yard: Rect, gate: { x: number; z: number }, desk: { x: number; z: number }, door: { x: number; z: number }, deskHp: number, shop: Rect | null = null): Siege {
  return { segs: yardWalls(yard, gate), piles: new Map(), deskHp, desk, door, yard, shop }
}

const inside = (r: Rect, x: number, z: number, pad = 0) => x > r.x0 + pad && x < r.x1 - pad && z > r.z0 + pad && z < r.z1 - pad
const pileAt = (st: Siege, id: number) => { let p = st.piles.get(id); if (!p) { p = newPile(); st.piles.set(id, p) } return p }

/** One step of the siege: steers every siege zombie (sets its goal) and claws walls and the desk. Run before
 *  stepDead. Returns the segments that broke this step. */
export function siegeStep(list: Dead[], st: Siege, dt: number): WallSeg[] {
  const broke: WallSeg[] = []
  const pressing = new Map<number, number>()
  for (const d of list) {
    if (!alive(d) || !d.siege) continue
    if (d.mind === 'hunt' && d.aware > 0) continue // it has you: stepDead chases
    d.mind = 'swarm'
    d.clawing = false
    if (inside(st.yard, d.x, d.z)) {
      // in the yard: to the shop door, then the desk
      const atDoor = Math.hypot(d.x - st.door.x, d.z - st.door.z) < SIEGE.doorM || (st.shop ? inside(st.shop, d.x, d.z) : true)
      const g = atDoor ? st.desk : st.door
      if (atDoor && Math.hypot(d.x - st.desk.x, d.z - st.desk.z) < SIEGE.deskM) {
        st.deskHp = Math.max(0, st.deskHp - WALL_DAMAGE[clawKind(d.kind)] * SIEGE.deskMul * dt)
        d.clawing = true; d.goalX = d.x; d.goalZ = d.z
      } else { d.goalX = g.x; d.goalZ = g.z }
      continue
    }
    // outside: a gap near? through it. An open pile near and it's a runner? over it. Else claw the weakest.
    const gap = nearestGap(st.segs, d.x, d.z)
    if (gap) { d.goalX = gap.x - gap.nx * 2; d.goalZ = gap.z - gap.nz * 2; continue }
    const seg = pickWeakest(st.segs, d.x, d.z) as WallSeg | null
    if (!seg) { d.goalX = st.desk.x; d.goalZ = st.desk.z; continue }
    const ox = seg.x + seg.nx * 0.75, oz = seg.z + seg.nz * 0.75
    const pile = st.piles.get(seg.id)
    if (pile && pile.openT > 0 && clawKind(d.kind) === 'runner' && Math.hypot(d.x - ox, d.z - oz) < SIEGE.pileM) {
      d.x = seg.x - seg.nx * 1.2; d.z = seg.z - seg.nz * 1.2 // up the heap and over
      continue
    }
    const near = Math.hypot(d.x - ox, d.z - oz)
    if (near < SIEGE.pileM) pressing.set(seg.id, (pressing.get(seg.id) ?? 0) + 1) // the crowd pressing this piece
    if (near < SIEGE.clawM) {
      d.clawing = true; d.goalX = d.x; d.goalZ = d.z
      d.heading = Math.atan2(-seg.nx, -seg.nz)
      if (claw(seg, clawKind(d.kind), dt)) broke.push(seg)
    } else {
      // spread along the wall a little so they don't all queue on one spot
      const side = ((d.uid % 5) - 2) * 0.5
      d.goalX = ox + (seg.nz !== 0 ? side : 0); d.goalZ = oz + (seg.nx !== 0 ? side : 0)
    }
  }
  for (const s of st.segs) {
    const n = pressing.get(s.id) ?? 0
    const p = st.piles.get(s.id)
    if (n > 0 || p) stepPile(pileAt(st, s.id), s.hp > 0 ? n : 0, dt)
  }
  return broke
}

/** The nearest broken segment within the pick radius. */
export function nearestGap(segs: readonly WallSeg[], x: number, z: number): WallSeg | null {
  let best: WallSeg | null = null, bd = WALL_DAMAGE.pickRadius
  for (const s of segs) if (s.hp <= 0) { const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; best = s } }
  return best
}

/** A zombie died at (x, z): if it was in an open pile, the pile gives a little. */
export function killedAt(st: Siege, x: number, z: number): void {
  for (const s of st.segs) {
    const p = st.piles.get(s.id)
    if (p && p.openT > 0 && Math.hypot(s.x + s.nx - x, s.z + s.nz - z) < SIEGE.pileM) pileKill(p)
  }
}

/** The open piles (for drawing the heaps). */
export function openPiles(st: Siege): WallSeg[] { return st.segs.filter((s) => (st.piles.get(s.id)?.openT ?? 0) > 0) }

// ---- the Bunkhouse door (C12.3) ----

export interface Bunk { placed: Placed; doorSec: number; turned: number }

/** Where a Bunkhouse's door is: the middle of its long side facing south (rot 0) or east (rot 1). */
export function doorOf(p: Placed): { x: number; z: number } {
  const f = footprint(p)
  return p.rot ? { x: f.x1 + 0.6, z: p.z } : { x: p.x, z: f.z1 + 0.6 }
}

/** At night, a zombie at the door counts; anywhere else (or by day) the door is safe again. Returns how many new
 *  sleepers turned this step. `sleepers`: how many sleep in this bunk. */
export function bunkStep(b: Bunk, list: readonly Dead[], dt: number, night: boolean, sleepers: number): number {
  const door = doorOf(b.placed)
  const at = night && list.some((d) => alive(d) && Math.hypot(d.x - door.x, d.z - door.z) < 1.5)
  if (!at) { b.doorSec = 0; b.turned = 0; return 0 }
  b.doorSec += dt
  const total = sleepersTurned(b.doorSec, sleepers)
  const fresh = Math.max(0, total - b.turned)
  b.turned = total
  return fresh
}

/** How many sleep in each finished Bunkhouse tonight (the colony fills them in order, 4 beds each). */
export function sleepersPer(bunks: readonly Bunk[], people: number): number[] {
  let left = people
  return bunks.map(() => { const n = Math.min(BUILDINGS.bunkhouse.beds ?? 4, Math.max(0, left)); left -= n; return n })
}
