// Holdfast walls, gates and defences (genre plan C8). Wall segments have health; the dead at a wall pick the
// weakest segment within reach and claw at it. The ideas are Fogline's (rules/defences.ts: wire slows them, walls
// they claw through, wear and repair); these are the modern pieces and numbers. Plain code: no three, no page.

export type WallTier = 'fence' | 'sandbag' | 'barrier' | 'concrete'
export type PieceId = WallTier | 'gate' | 'spikes' | 'wire' | 'floodlight'

/** Tim: costs (materials), health, what unlocks each, and what the traps do. */
export const WALLS = {
  tiers: {
    fence: { name: 'Fence', materials: 2, hp: 200 },
    sandbag: { name: 'Sandbags', materials: 4, hp: 600 },
    barrier: { name: 'Barrier', materials: 6, hp: 1200, needsBuilding: 'workshop', needsResearch: 'betterwalls' },
    concrete: { name: 'Concrete', materials: 10, hp: 2500, needsResearch: 'fortification' },
  } as Record<WallTier, { name: string; materials: number; hp: number; needsBuilding?: string; needsResearch?: string }>,
  gate: { name: 'Gate', materials: 6, hp: 600, fortifiedMul: 2 },
  spikes: { name: 'Spikes', materials: 2, dps: 15, slow: 0.5, hp: 300 },
  wire: { name: 'Wire', materials: 3, slow: 0.7, durability: 20 },
  floodlight: { name: 'Floodlight', materials: 2, needsPower: true },
  /** Segment length (m). */
  segment: 4,
}

/** Tim: how hard each kind hits a wall (health a second) and the Bloater's burst. */
export const WALL_DAMAGE = { walker: 6, runner: 4, brute: 30, bloaterBurst: 300, bloaterRadius: 4, pickRadius: 20 }

export interface Segment { id: number; tier: WallTier | 'gate'; x: number; z: number; hp: number; max: number }

export function makeSegment(id: number, tier: WallTier | 'gate', x: number, z: number, fortified = false): Segment {
  const max = tier === 'gate' ? WALLS.gate.hp * (fortified ? WALLS.gate.fortifiedMul : 1) : WALLS.tiers[tier].hp
  return { id, tier, x, z, hp: max, max }
}

/** The standing segment a zombie at (x, z) goes for: the weakest within reach (ties: the nearest), or null. */
export function pickWeakest(segs: readonly Segment[], x: number, z: number, radius = WALL_DAMAGE.pickRadius): Segment | null {
  let best: Segment | null = null, bd = Infinity
  for (const s of segs) {
    if (s.hp <= 0) continue
    const d = Math.hypot(s.x - x, s.z - z)
    if (d > radius) continue
    if (!best || s.hp < best.hp - 1e-9 || (Math.abs(s.hp - best.hp) < 1e-9 && d < bd)) { best = s; bd = d }
  }
  return best
}

/** Claw at a segment for dt seconds. Returns true if it broke this time. */
export function claw(s: Segment, kind: 'walker' | 'runner' | 'brute', dt: number): boolean {
  if (s.hp <= 0) return false
  s.hp = Math.max(0, s.hp - WALL_DAMAGE[kind] * dt)
  return s.hp <= 0
}

/** A Bloater bursts at (x, z): every segment within its radius takes the burst. Returns the ones it broke. */
export function burst(segs: Segment[], x: number, z: number): Segment[] {
  const broke: Segment[] = []
  for (const s of segs) if (s.hp > 0 && Math.hypot(s.x - x, s.z - z) <= WALL_DAMAGE.bloaterRadius) { s.hp = Math.max(0, s.hp - WALL_DAMAGE.bloaterBurst); if (s.hp <= 0) broke.push(s) }
  return broke
}

/** Materials to put a segment back to full (a share of its build cost, rounded up to a tenth). */
export function repairCost(s: Segment): number {
  const cost = s.tier === 'gate' ? WALLS.gate.materials : WALLS.tiers[s.tier].materials
  return Math.ceil(cost * (1 - s.hp / s.max) * 10) / 10
}

/** Repair with `pts` repair points (1 point = 1% of its health), or fully with `full`. Returns points used. */
export function repair(s: Segment, pts: number): number {
  const need = (1 - s.hp / s.max) * 100
  const used = Math.min(need, Math.max(0, pts))
  s.hp = Math.min(s.max, s.hp + used / 100 * s.max)
  return used
}

/** Can this wall tier be built now? */
export function tierUnlocked(t: WallTier, o: { buildings: string[]; research: string[] }): boolean {
  const d = WALLS.tiers[t]
  return (!d.needsBuilding || o.buildings.includes(d.needsBuilding)) && (!d.needsResearch || o.research.includes(d.needsResearch))
}

/** Speed share for a zombie standing in these traps (they stack by multiplying what is left). */
export function trapSlow(inSpikes: boolean, inWire: boolean): number {
  return (inSpikes ? 1 - WALLS.spikes.slow : 1) * (inWire ? 1 - WALLS.wire.slow : 1)
}
