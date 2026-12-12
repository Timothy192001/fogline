// Genre C14 (pure): what the modern special dead do in the town and the swarms, on top of deadsim.ts. Screechers
// scream (a short stun and every dead within earshot comes), Bloaters burst (gas, and walls within 4 m take 300),
// Armoured and the Bulwark take little from the front, a Listener's grab kills unless you carry a knife. Which kinds
// turn up grows with the days. Plain code (plan rule R6).
import type { DeadId } from './dead.ts'
import { armourShare, listenerGrab } from './dead.ts'

/** Tim: how many of each kind. town = share of a block's dead (the rest walkers); swarm = share of a swarm by the
 *  day it comes (each row applies from its day on). */
export const KIND_MIX = {
  town: { runner: 0.12, crawler: 0.06, screecher: 0.03, bloater: 0.03, armoured: 0.02, listener: 0.015 } as Partial<Record<DeadId, number>>,
  swarm: [
    { from: 1, mix: { runner: 0.15 } },
    { from: 4, mix: { runner: 0.15, crawler: 0.05, screecher: 0.03, bloater: 0.04 } },
    { from: 9, mix: { runner: 0.16, crawler: 0.05, screecher: 0.04, bloater: 0.05, armoured: 0.04 } },
    { from: 15, mix: { runner: 0.18, crawler: 0.05, screecher: 0.05, bloater: 0.06, armoured: 0.06, listener: 0.02 } },
  ] as { from: number; mix: Partial<Record<DeadId, number>> }[],
}

/** Tim: the specials. screech: range, seconds between screams, your stun, how far it calls. bloater: burst reach on
 *  walls and their damage, the gas cloud. bulwark: its size, hit points, what it does to walls. */
export const SPECIAL = {
  screech: { rangeM: 12, everySec: 9, stunSec: 1.0, callM: 35 },
  bloater: { wallM: 4, wallDamage: 300, gasM: 3.5, gasSec: 6, gasDps: 12 },
  bulwark: { scale: 1.7, hp: 4200, wallMul: 4, day: 30 },
  /** Knives you start with (each saves you from one Listener grab). */
  knives: 1,
}

/** Pick a kind from a mix (shares; whatever is left over is a walker). */
export function pickKind(mix: Partial<Record<DeadId, number>>, r: number): DeadId {
  let acc = 0
  for (const [k, v] of Object.entries(mix) as [DeadId, number][]) { acc += v; if (r < acc) return k }
  return 'walker'
}

/** A swarm member's kind on `day`. */
export function swarmKind(day: number, r: number): DeadId {
  let row = KIND_MIX.swarm[0]
  for (const s of KIND_MIX.swarm) if (day >= s.from) row = s
  return pickKind(row.mix, r)
}

/** A Screecher's scream timer: counts down while it hunts you within range; true on the frame it screams. */
export function screechStep(timer: { t: number }, dt: number, hunting: boolean, dist: number): boolean {
  if (!hunting || dist > SPECIAL.screech.rangeM) { timer.t = Math.min(timer.t, SPECIAL.screech.everySec * 0.4); return false }
  timer.t -= dt
  if (timer.t > 0) return false
  timer.t = SPECIAL.screech.everySec
  return true
}

/** Indices of the walls a Bloater bursting at (x, z) hurts, and by how much each. */
export function bloaterWalls(x: number, z: number, walls: readonly { x: number; z: number; hp: number }[]): { i: number; damage: number }[] {
  const out: { i: number; damage: number }[] = []
  walls.forEach((w, i) => { if (w.hp > 0 && Math.hypot(w.x - x, w.z - z) <= SPECIAL.bloater.wallM) out.push({ i, damage: SPECIAL.bloater.wallDamage }) })
  return out
}

/** Gas from a burst Bloater: damage per second at (x, z) from the clouds still hanging. */
export function gasDps(clouds: readonly { x: number; z: number; t: number }[], x: number, z: number): number {
  let d = 0
  for (const c of clouds) if (c.t < SPECIAL.bloater.gasSec && Math.hypot(c.x - x, c.z - z) <= SPECIAL.bloater.gasM) d += SPECIAL.bloater.gasDps
  return d
}

/** Share of a hit that gets through. Armoured and the Bulwark: little from the front (shoot the back or the legs). */
export function hitShare(kind: DeadId, heading: number, fromX: number, fromZ: number, atX: number, atZ: number, part: 'head' | 'body' | 'limb'): number {
  if (kind !== 'armoured' && kind !== 'bulwark') return 1
  const toShooter = Math.atan2(fromX - atX, fromZ - atZ)
  return armourShare(toShooter - heading, part)
}

/** A Listener reached you: with a knife you stab it off (the knife breaks), without one it is the end. */
export function grab(knives: number): { damage: number; knives: number; killsIt: boolean } {
  const g = listenerGrab(knives)
  return g.dead ? { damage: 9999, knives: 0, killsIt: false } : { damage: 0, knives: g.knivesLeft, killsIt: true }
}
