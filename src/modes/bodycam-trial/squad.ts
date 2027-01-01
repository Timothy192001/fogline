// Advancing trench riflemen for Bodycam Trench Zombies. Pure logic (no three
// import) so node tests can verify formation, steering, spacing and fire lines.
import type { Daybreak } from './daybreak.ts'

export interface Point { x: number; z: number }

export interface SquadThreat {
  readonly x: number
  readonly z: number
  readonly alive: boolean
}

export interface SquadSlot {
  /** Lateral offset from the player (metres). */
  readonly dx: number
  /** Forward offset from the player along -Z (negative = ahead). */
  readonly dz: number
  /** Optional dedicated trench lane x-coordinate (undefined = follow player's lane). */
  readonly lane?: number
}

// Seven riflemen join the Bodycam Trial partner (8 total soldiers on desktop,
// 5 total on phone/low). The first four run right beside and ahead of the
// player in the centre trench; the outer three push the flanking trenches.
export const SQUAD_SLOTS: readonly SquadSlot[] = [
  { dx: 1.55, dz: -3.2 },
  { dx: -1.75, dz: -4.8 },
  { dx: 1.25, dz: -7.6 },
  { dx: -1.35, dz: -1.6 },
  { dx: 0.9, dz: 1.8 },
  { dx: 0, dz: -5.5, lane: -22 },
  { dx: 0, dz: -5.5, lane: 22 },
]

export interface SquadSoldier {
  readonly index: number
  readonly slot: SquadSlot
  x: number
  z: number
  heading: number
  aim: number
  speed: number
  backpedal: boolean
  reload: number
  aiming: boolean
  targetIndex: number
}

const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

export function createSquad(count: number, start: Point, field: Daybreak): SquadSoldier[] {
  const n = clamp(count, 0, SQUAD_SLOTS.length)
  return Array.from({ length: n }, (_, index) => {
    const slot = SQUAD_SLOTS[index]
    const raw = {
      x: slot.lane !== undefined ? slot.lane + slot.dx : start.x + slot.dx,
      z: start.z + slot.dz,
    }
    field.constrain(raw, 0.5)
    return {
      index,
      slot,
      x: raw.x,
      z: raw.z,
      heading: Math.PI, // facing -Z down the trench
      aim: Math.PI,
      speed: 0,
      backpedal: false,
      reload: 0.8 + index * 0.31,
      aiming: false,
      targetIndex: -1,
    }
  })
}

export interface SquadShot {
  readonly soldierIndex: number
  readonly targetIndex: number
}

/** Advance every rifleman one tick using Daybreak trench steering and fire lines. */
export function stepSquad(
  men: SquadSoldier[],
  player: Point,
  threats: readonly SquadThreat[],
  field: Daybreak,
  dt: number,
  random: () => number = Math.random,
): SquadShot[] {
  const shots: SquadShot[] = []
  for (const m of men) {
    // 1. Pick nearest visible alive threat within 24 m.
    let bestIdx = -1
    let bestDist = 24
    for (let i = 0; i < threats.length; i++) {
      const t = threats[i]
      if (!t.alive) continue
      const d = Math.hypot(t.x - m.x, t.z - m.z)
      if (d >= bestDist) continue
      if (!field.clear(m, t, 0.12)) continue
      bestDist = d
      bestIdx = i
    }
    m.targetIndex = bestIdx
    const threat = bestIdx >= 0 ? threats[bestIdx] : undefined

    // 2. Compute desired formation station in the trench network.
    const goal = {
      x: m.slot.lane !== undefined ? m.slot.lane + m.slot.dx : player.x + m.slot.dx,
      z: player.z + m.slot.dz,
    }
    field.constrain(goal, 0.52)

    // If a zombie is very close, hold ground or ease back slightly while firing.
    const closeThreat = !!threat && bestDist < 5.5
    const steerTarget = closeThreat ? { x: m.x, z: m.z } : field.steer(m, goal)
    const dx = steerTarget.x - m.x
    const dz = steerTarget.z - m.z
    const dist = Math.hypot(dx, dz)

    // Sprint up to catch the player, jog alongside, slow to shoot.
    let maxSpeed = dist > 6 ? 3.85 : 3.1
    if (threat && bestDist < 12) maxSpeed = Math.min(maxSpeed, 1.55)
    let nx = m.x
    let nz = m.z
    if (dist > 0.25 && !closeThreat) {
      const step = Math.min(dist, maxSpeed * dt)
      nx += (dx / dist) * step
      nz += (dz / dist) * step
    }

    // 3. Yield personal space around the player and fellow soldiers.
    const px = nx - player.x, pz = nz - player.z, pg = Math.hypot(px, pz)
    if (pg < 1.15) {
      const push = 1.15 - pg
      nx += (pg > 0.01 ? px / pg : (m.index % 2 ? 1 : -1)) * push
      nz += (pg > 0.01 ? pz / pg : 0) * push
    }
    for (const other of men) {
      if (other === m) continue
      const ox = nx - other.x, oz = nz - other.z, og = Math.hypot(ox, oz)
      if (og < 0.85) {
        const push = (0.85 - og) * 0.5
        nx += (og > 0.01 ? ox / og : 1) * push
        nz += (og > 0.01 ? oz / og : 0) * push
      }
    }

    const constrained = field.constrain({ x: nx, z: nz }, 0.48)
    nx = constrained.x
    nz = constrained.z

    const moved = Math.hypot(nx - m.x, nz - m.z)
    m.speed = dt > 0 ? moved / dt : 0

    // 4. Orient heading and aim smoothly (same feel as Trial's Partner).
    const look = threat ? Math.atan2(threat.x - nx, threat.z - nz)
      : dist > 0.35 ? Math.atan2(dx, dz) : Math.PI
    const travel = Math.atan2(nx - m.x, nz - m.z)
    m.backpedal = !!threat && m.speed > 0.55 && Math.cos(travel - look) < -0.65
    const face = m.speed > 0.55 ? travel + (m.backpedal ? Math.PI : 0) : look
    m.heading += clamp(wrap(face - m.heading), -5.0 * dt, 5.0 * dt)
    const reachAngle = m.heading + clamp(wrap(look - m.heading), -1.05, 1.05)
    m.aim += clamp(wrap(reachAngle - m.aim), -6.5 * dt, 6.5 * dt)
    m.x = nx
    m.z = nz

    // 5. Fire staggered rifle shots when aimed at a clear target.
    m.reload = Math.max(0, m.reload - dt)
    m.aiming = !!threat && m.speed < 2.2
    if (threat && m.aiming && m.reload <= 0 && Math.abs(wrap(look - m.aim)) < 0.22) {
      m.reload = 1.65 + random() * 1.25
      shots.push({ soldierIndex: m.index, targetIndex: bestIdx })
    }
  }
  return shots
}
