// Genre C11 (pure): Holdfast's dead as plain data. Every zombie in Ridgeway is a crowd Member (src/genre/crowdrules.ts)
// with a kind, health and a mind: idle ones drift round where they stand, ones that see or hear you hunt you, swarm
// ones walk at the Holdfast. Near ones get a full body (deadui.ts), far ones a card. Buildings push them aside (they
// slide along walls); they never walk through one. Shots are a ray against a standing capsule (head / body / legs).
// Plain code: no three, no page (plan rule R6).
import { makeMember, type Member } from '../../genre/crowdrules.ts'
import { deadHp, MODERN_DEAD, type DeadId } from './dead.ts'
import { SPECIAL } from './specials.ts'
import type { BlockId } from './outposts.ts'
import { runnerSees, NIGHT } from './night.ts'

/** Tim: Ridgeway's dead. perBlock = how many stand in each block at the start (a Blight Nest's block has nestExtra
 *  more); sightM by day/night; how long they keep hunting after losing you; reach, swing and damage per hit. */
export const TOWN_DEAD = {
  perBlock: 6, nestExtra: 4, wanderM: 5, wanderSec: [4, 9] as [number, number],
  sightM: { day: 14, night: 9 }, forgetSec: 10,
  reach: 1.25, swingSec: 0.8, hitAt: 0.45, cooldownSec: 1.3,
  damage: { walker: 9, runner: 7, crawler: 6, screecher: 8, bloater: 10, armoured: 18, listener: 40, nightrunner: 12, bulwark: 40 } as Record<DeadId, number>,
  speed: { walker: [0.7, 1.05], runner: [3.0, 3.8], crawler: [0.35, 0.55], screecher: [0.8, 1.1], bloater: [0.6, 0.8], armoured: [0.9, 1.1], listener: [1.6, 2.0], nightrunner: [7, 7], bulwark: [0.8, 0.8] } as Record<DeadId, [number, number]>,
  /** When hunting they move this much faster (they lurch at you). */
  huntMul: 1.35,
  radius: 0.35, height: 1.8, crawlHeight: 0.55, headFrom: 1.5, legsBelow: 0.8,
  /** A body lies this long before it goes. */
  corpseSec: 8,
  /** They keep this far apart (cheap push, only near the player). */
  personalM: 0.7, crowdCheckM: 30,
  /** A blind Listener still notices you this close (your steps). */
  listenerNearM: 3,
}

export type Mind = 'idle' | 'hunt' | 'swarm'

export interface Dead extends Member {
  uid: number
  kind: DeadId
  hp: number
  max: number
  /** The block it belongs to (for clearing), or null for swarms and prowlers. */
  block: BlockId | null
  mind: Mind
  homeX: number; homeZ: number
  /** Seconds it keeps hunting without seeing you. */
  aware: number
  /** Seconds until it picks a new idle spot. */
  wander: number
  /** Time left in a swing; the hit lands as it passes hitAt. */
  swing: number
  cooldown: number
  /** -1 alive, else seconds dead. */
  deadT: number
  /** Where the swarm is walking to. */
  goalX: number; goalZ: number
  /** Seconds left fleeing a light (Nightrunners, C13). */
  flee: number
  /** Part of a swarm at the walls (siege.ts steers it; it only turns on you when you are right there). */
  siege: boolean
  /** Clawing at a wall or the desk this step (it swings without walking). */
  clawing: boolean
}

export interface Rect2 { minX: number; maxX: number; minZ: number; maxZ: number }

let uid = 1
/** A new zombie of `kind` at (x, z). */
export function makeDead(kind: DeadId, x: number, z: number, rnd: () => number, block: BlockId | null = null): Dead {
  const [a, b] = TOWN_DEAD.speed[kind]
  const m = makeMember(x, z, x, z, a + (b - a) * rnd(), rnd)
  const hp = kind === 'bulwark' ? SPECIAL.bulwark.hp : deadHp(kind) || 2000
  if (kind === 'bulwark') m.scale = SPECIAL.bulwark.scale
  return { ...m, uid: uid++, kind, hp, max: hp, block, mind: 'idle', homeX: x, homeZ: z, aware: 0, wander: rnd() * 3, swing: 0, cooldown: 0, deadT: -1, goalX: x, goalZ: z, flee: 0, siege: false, clawing: false }
}

export const alive = (d: Dead): boolean => d.deadT < 0

/** Fill the blocks with their dead. `rect(b)` is the block's ground; `blocked(x, z)` is true inside a building. */
export function populate(rnd: () => number, o: { blocks: readonly BlockId[]; nests: readonly BlockId[]; outposts: readonly BlockId[]; rect(b: BlockId): { x0: number; x1: number; z0: number; z1: number }; blocked(x: number, z: number): boolean; perBlock?: number; pick?: (r: number) => DeadId }): Dead[] {
  const out: Dead[] = []
  for (const b of o.blocks) {
    if (o.outposts.includes(b)) continue
    const n = (o.perBlock ?? TOWN_DEAD.perBlock) + (o.nests.includes(b) ? TOWN_DEAD.nestExtra : 0)
    const r = o.rect(b)
    for (let i = 0; i < n; i++) {
      let x = 0, z = 0
      for (let k = 0; k < 20; k++) { x = r.x0 + 1 + rnd() * (r.x1 - r.x0 - 2); z = r.z0 + 1 + rnd() * (r.z1 - r.z0 - 2); if (!o.blocked(x, z)) break }
      const kind: DeadId = o.pick ? o.pick(rnd()) : rnd() < 0.12 ? 'runner' : 'walker'
      out.push(makeDead(kind, x, z, rnd, b))
    }
  }
  return out
}

export interface DeadCtx {
  px: number; pz: number
  /** The player can be seen (not hidden in Plan mode or a menu). */
  visible: boolean
  night: boolean
  speedMul: number
  boxes: readonly Rect2[]
  rnd: () => number
  /** Lit ground (floodlights, your UV torch): Nightrunners will not step into it and flee if caught in it (C13). */
  lit?: (x: number, z: number) => boolean
}

/** Push (x, z) out of every box, sliding along the face it is nearest. */
export function pushOut(p: { x: number; z: number }, r: number, boxes: readonly Rect2[]): boolean {
  let hit = false
  for (const b of boxes) {
    if (p.x < b.minX - r || p.x > b.maxX + r || p.z < b.minZ - r || p.z > b.maxZ + r) continue
    const l = p.x - (b.minX - r), rr = b.maxX + r - p.x, f = p.z - (b.minZ - r), k = b.maxZ + r - p.z
    const m = Math.min(l, rr, f, k)
    if (m === l) p.x = b.minX - r; else if (m === rr) p.x = b.maxX + r; else if (m === f) p.z = b.minZ - r; else p.z = b.maxZ + r
    hit = true
  }
  return hit
}

export interface DeadHit { uid: number; kind: DeadId; damage: number }

/** Move everyone one step. Returns the hits that landed on the player this step. */
export function stepDead(list: Dead[], dt: number, c: DeadCtx): DeadHit[] {
  const hits: DeadHit[] = []
  const sight = c.night ? TOWN_DEAD.sightM.night : TOWN_DEAD.sightM.day
  for (const d of list) {
    if (!alive(d)) { d.deadT += dt; continue }
    d.cooldown = Math.max(0, d.cooldown - dt)
    d.flee = Math.max(0, d.flee - dt)
    const pd = Math.hypot(c.px - d.x, c.pz - d.z)
    // the mind: see you (blind Listeners only hear: hear() below), forget you, or keep to the swarm
    // Nightrunners see in a long cone (C13) and call the others near them; the rest see a circle
    const sees = d.kind === 'nightrunner' ? runnerSees({ x: d.x, z: d.z, yaw: d.heading }, { x: c.px, z: c.pz }) || pd < 4 : pd < (d.siege ? TOWN_DEAD.reach * 2.5 : sight)
    if (c.visible && (d.kind === 'listener' ? pd < TOWN_DEAD.listenerNearM : sees)) {
      if (d.kind === 'nightrunner' && d.mind !== 'hunt') for (const o of list) if (o !== d && o.kind === 'nightrunner' && alive(o) && Math.hypot(o.x - d.x, o.z - d.z) <= NIGHT.runner.callM) { o.mind = 'hunt'; o.aware = TOWN_DEAD.forgetSec }
      d.aware = d.siege ? 2 : TOWN_DEAD.forgetSec; d.mind = 'hunt'
    }
    if (d.kind === 'nightrunner' && c.lit?.(d.x, d.z)) d.flee = NIGHT.runner.fleeSec
    if (d.mind === 'hunt') {
      d.aware -= dt
      if (d.aware > 0 && c.visible) { d.tx = c.px; d.tz = c.pz }
      else if (Math.hypot(d.tx - d.x, d.tz - d.z) < 0.6 || d.aware < -TOWN_DEAD.forgetSec) { d.mind = d.block ? 'idle' : d.goalX !== d.x || d.goalZ !== d.z ? 'swarm' : 'idle'; d.homeX = d.x; d.homeZ = d.z }
    }
    if (d.mind === 'swarm') { d.tx = d.goalX; d.tz = d.goalZ }
    if (d.mind === 'idle') {
      d.wander -= dt
      if (d.wander <= 0) {
        const [a, b] = TOWN_DEAD.wanderSec
        d.wander = a + (b - a) * c.rnd()
        const ang = c.rnd() * Math.PI * 2, r = c.rnd() * TOWN_DEAD.wanderM
        d.tx = d.homeX + Math.sin(ang) * r; d.tz = d.homeZ + Math.cos(ang) * r
      }
    }
    // swing at you when close
    if (d.swing > 0) {
      const before = d.swing
      d.swing = Math.max(0, d.swing - dt)
      const at = TOWN_DEAD.swingSec - TOWN_DEAD.hitAt
      if (before > at && d.swing <= at && pd < TOWN_DEAD.reach + 0.35 && c.visible) hits.push({ uid: d.uid, kind: d.kind, damage: TOWN_DEAD.damage[d.kind] })
    } else if (d.mind === 'hunt' && pd < TOWN_DEAD.reach && d.cooldown <= 0 && c.visible) {
      d.swing = TOWN_DEAD.swingSec; d.cooldown = TOWN_DEAD.cooldownSec
    } else if (d.clawing && d.cooldown <= 0) { d.swing = TOWN_DEAD.swingSec; d.cooldown = TOWN_DEAD.swingSec + 0.2 }
    // walk (slowly while swinging), away from a light while fleeing
    let dx = d.tx - d.x, dz = d.tz - d.z
    if (d.flee > 0) { dx = d.x - c.px; dz = d.z - c.pz }
    const dist = Math.hypot(dx, dz)
    const stop = d.mind === 'hunt' && d.flee <= 0 ? TOWN_DEAD.reach * 0.8 : 0.2
    if (dist > stop) {
      const sp = d.speed * c.speedMul * (d.mind === 'idle' ? 0.6 : d.mind === 'hunt' ? TOWN_DEAD.huntMul : 1) * (d.swing > 0 ? 0.15 : 1)
      const s = Math.min(dist - stop, sp * dt)
      const nx = d.x + (dx / dist) * s, nz = d.z + (dz / dist) * s
      // a Nightrunner stops at the edge of the light rather than step in
      if (!(d.kind === 'nightrunner' && d.flee <= 0 && c.lit?.(nx, nz))) { d.x = nx; d.z = nz }
      d.heading = Math.atan2(dx, dz)
    } else if (d.mind === 'hunt') d.heading = Math.atan2(c.px - d.x, c.pz - d.z)
    pushOut(d, TOWN_DEAD.radius, c.boxes)
  }
  // keep apart near the player (cheap: only those within crowdCheckM)
  const near = list.filter((d) => alive(d) && Math.abs(d.x - c.px) < TOWN_DEAD.crowdCheckM && Math.abs(d.z - c.pz) < TOWN_DEAD.crowdCheckM)
  const P = TOWN_DEAD.personalM
  for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
    const a = near[i], b = near[j]
    const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz
    if (d2 >= P * P || d2 < 1e-8) continue
    const d = Math.sqrt(d2), k = (P - d) / d * 0.5
    a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k
  }
  return hits
}

/** A noise at (x, z) heard within `radius`: idle and swarm dead within it come to look. */
export function hear(list: Dead[], x: number, z: number, radius: number): number {
  let n = 0
  for (const d of list) {
    if (!alive(d) || Math.hypot(d.x - x, d.z - z) > radius) continue
    if (d.mind !== 'hunt' || d.aware <= 0) { d.mind = 'hunt'; d.aware = 0.01; d.tx = x; d.tz = z; n++ }
  }
  return n
}

/** Send the dead in `list` (or new ones) to a goal: a swarm walking at the Holdfast. */
export function goTo(d: Dead, x: number, z: number): void { d.goalX = x; d.goalZ = z; d.mind = 'swarm'; d.block = null }

export type DeadPart = 'head' | 'body' | 'limb'
export interface RayHit { d: Dead; t: number; part: DeadPart; y: number }

/** The nearest living zombie a ray (origin o, unit direction v) hits within `range`. */
export function rayDead(list: readonly Dead[], o: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }, range: number): RayHit | null {
  let best: RayHit | null = null
  const h = Math.hypot(v.x, v.z)
  if (h < 1e-6) return null
  for (const d of list) {
    if (!alive(d)) continue
    // closest approach of the ray to the zombie's axis, in the ground plane
    const ex = d.x - o.x, ez = d.z - o.z
    const tc = (ex * v.x + ez * v.z) / (h * h)
    if (tc < 0) continue
    const lx = o.x + v.x * tc - d.x, lz = o.z + v.z * tc - d.z
    const r = TOWN_DEAD.radius * d.scale
    const l2 = lx * lx + lz * lz
    if (l2 > r * r) continue
    const t = tc - Math.sqrt(r * r - l2) / h
    if (t > range || (best && t >= best.t)) continue
    const y = o.y + v.y * Math.max(0, t)
    const top = (MODERN_DEAD[d.kind].logic === 'crawler' ? TOWN_DEAD.crawlHeight : TOWN_DEAD.height) * d.scale
    if (y < 0 || y > top) continue
    const part: DeadPart = d.kind === 'crawler' ? 'body' : y > TOWN_DEAD.headFrom * d.scale ? 'head' : y < TOWN_DEAD.legsBelow * d.scale ? 'limb' : 'body'
    best = { d, t: Math.max(0, t), part, y }
  }
  return best
}

/** Who a melee swing from (x, z) facing `yaw` reaches (nearest first, at most `max`). */
export function meleeDead(list: readonly Dead[], x: number, z: number, yaw: number, reach: number, coneDeg: number, max: number): Dead[] {
  const fx = Math.sin(yaw), fz = Math.cos(yaw), cos = Math.cos((coneDeg / 2) * Math.PI / 180)
  return list
    .filter((d) => {
      if (!alive(d)) return false
      const dx = d.x - x, dz = d.z - z, dist = Math.hypot(dx, dz)
      if (dist > reach + TOWN_DEAD.radius) return false
      return dist < 0.4 || (dx * fx + dz * fz) / dist >= cos
    })
    .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))
    .slice(0, max)
}

/** Hurt a zombie. Returns true if this killed it. */
export function hurtDead(d: Dead, dmg: number): boolean {
  if (!alive(d) || dmg <= 0) return false
  d.hp -= dmg
  if (d.hp <= 0) { d.hp = 0; d.deadT = 0; d.swing = 0; return true }
  if (d.mind !== 'hunt') { d.mind = 'hunt'; d.aware = TOWN_DEAD.forgetSec }
  return false
}

/** Drop bodies that have lain long enough (or at once, if far: nobody sees them go). */
export function sweep(list: Dead[]): void {
  for (let i = list.length - 1; i >= 0; i--) { const d = list[i]; if (d.deadT >= TOWN_DEAD.corpseSec || (d.deadT >= 0 && !d.near)) list.splice(i, 1) }
}

/** Seconds each block has been clear of the living dead (claiming needs OUTPOST.clearSec). */
export function stepClear(timers: Partial<Record<BlockId, number>>, list: readonly Dead[], dt: number, blocks: readonly BlockId[], rect: (b: BlockId) => { x0: number; x1: number; z0: number; z1: number }): void {
  for (const b of blocks) {
    const r = rect(b)
    const busy = list.some((d) => alive(d) && d.x > r.x0 && d.x < r.x1 && d.z > r.z0 && d.z < r.z1)
    timers[b] = busy ? 0 : (timers[b] ?? 0) + dt
  }
}

/** Tim: your health in Holdfast. Health comes back after `regenAfter` s without a hit; going down costs the body you
 *  play `downInjury` injury and everything you carry, and you wake in the yard. */
export const PLAYER_HP = { max: 100, regenPerSec: 2, regenAfter: 6, downInjury: 45 }

/** How far a ray (unit direction v) goes before a wall or building (boxes with a top), up to `range`. */
export function rayBoxes(o: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }, boxes: readonly (Rect2 & { top: number })[], range: number): number {
  let best = range
  for (const b of boxes) {
    let t0 = 0, t1 = best
    for (const [p, d, lo, hi] of [[o.x, v.x, b.minX, b.maxX], [o.y, v.y, -1, b.top], [o.z, v.z, b.minZ, b.maxZ]] as const) {
      if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) { t0 = Infinity; break } continue }
      let a = (lo - p) / d, c = (hi - p) / d
      if (a > c) [a, c] = [c, a]
      t0 = Math.max(t0, a); t1 = Math.min(t1, c)
      if (t0 > t1) break
    }
    if (t0 <= t1 && t0 < best) best = t0
  }
  return best
}
