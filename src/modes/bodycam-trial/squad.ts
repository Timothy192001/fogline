// Trench-line squad of Trial-partner clones for Bodycam Trench Zombies.
// Pure logic (no three import) so Node tests can verify trench holding, advancing and firing.
import { TRENCH_HALF_LEN, TRENCH_HALF_W, type Daybreak } from './daybreak.ts'

export interface Point { x: number; z: number }

export interface SquadThreat {
  readonly x: number
  readonly z: number
  readonly alive: boolean
}

export interface SquadSlot {
  /** Lateral offset from the player along the horizontal trench line (metres). */
  readonly dx: number
  /** Front-to-back offset inside the 2.2 m wide trench (negative = closer to front parapet). */
  readonly dz: number
}

// Seven clones join the Bodycam Trial partner (8 allies on desktop, 5 on phone/low).
// They spread horizontally along the parapet so everyone has a clean firing lane over the bags.
export const SQUAD_SLOTS: readonly SquadSlot[] = [
  { dx: -2.4, dz: -0.26 },
  { dx:  2.4, dz: -0.26 },
  { dx: -5.2, dz: -0.18 },
  { dx:  5.2, dz: -0.18 },
  { dx: -8.4, dz: -0.22 },
  { dx:  8.4, dz: -0.22 },
  { dx: -11.4, dz: -0.18 },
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
  const tz = field.waves.currentTrenchZ()
  return Array.from({ length: n }, (_, index) => {
    const slot = SQUAD_SLOTS[index]
    const raw = {
      x: clamp(start.x + slot.dx, -TRENCH_HALF_LEN + 0.8, TRENCH_HALF_LEN - 0.8),
      z: clamp(tz + slot.dz, tz - TRENCH_HALF_W + 0.48, tz + TRENCH_HALF_W - 0.48),
    }
    field.constrain(raw, 0.48)
    return {
      index,
      slot,
      x: raw.x,
      z: raw.z,
      heading: Math.PI, // facing -Z across no man's land
      aim: Math.PI,
      speed: 0,
      backpedal: false,
      reload: 0.7 + index * 0.28,
      aiming: false,
      targetIndex: -1,
    }
  })
}

export interface SquadShot {
  readonly soldierIndex: number
  readonly targetIndex: number
}

/** Advance every clone one tick: hold the trench line during waves, climb out & advance when clear. */
export function stepSquad(
  men: SquadSoldier[],
  player: Point,
  threats: readonly SquadThreat[],
  field: Daybreak,
  dt: number,
  random: () => number = Math.random,
): SquadShot[] {
  const shots: SquadShot[] = []
  const phase = field.waves.phase
  const tz = field.waves.currentTrenchZ()
  const nextZ = field.waves.nextTrenchZ()
  const movingUp = phase === 'vaulting' || phase === 'advancing'

  for (const m of men) {
    // 1. Pick nearest visible alive threat within 34 m across no man's land.
    let bestIdx = -1
    let bestDist = 34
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

    // 2. Compute desired station: firing line inside the active trench, or pushing across no man's land.
    let goalX: number
    let goalZ: number
    if (movingUp) {
      goalX = clamp(player.x + m.slot.dx * 0.78, -TRENCH_HALF_LEN + 0.9, TRENCH_HALF_LEN - 0.9)
      const leadZ = Math.min(player.z - 1.2, tz - TRENCH_HALF_W - 1.4)
      goalZ = nextZ !== null ? Math.max(nextZ + m.slot.dz, leadZ + m.slot.dz) : leadZ
    } else {
      goalX = clamp(player.x + m.slot.dx, -TRENCH_HALF_LEN + 0.8, TRENCH_HALF_LEN - 0.8)
      goalZ = clamp(tz + m.slot.dz, tz - TRENCH_HALF_W + 0.48, tz + TRENCH_HALF_W - 0.48)
    }

    const goal = field.constrain({ x: goalX, z: goalZ }, 0.48)
    const closeThreat = !movingUp && !!threat && bestDist < 5.5
    const steerTarget = closeThreat ? { x: m.x, z: m.z } : field.steer(m, goal)
    const dx = steerTarget.x - m.x
    const dz = steerTarget.z - m.z
    const dist = Math.hypot(dx, dz)

    let maxSpeed = movingUp ? 3.8 : (dist > 4 ? 3.4 : 2.6)
    if (!movingUp && threat && bestDist < 18) maxSpeed = Math.min(maxSpeed, 1.5)
    let nx = m.x
    let nz = m.z
    if (dist > 0.22 && !closeThreat) {
      const step = Math.min(dist, maxSpeed * dt)
      nx += (dx / dist) * step
      nz += (dz / dist) * step
    }

    // 3. Yield personal space around the player and fellow clones (primarily laterally in narrow trenches).
    const px = nx - player.x, pz = nz - player.z, pg = Math.hypot(px, pz)
    if (pg < 1.05) {
      const push = 1.05 - pg
      nx += (pg > 0.01 ? px / pg : (m.index % 2 ? 1 : -1)) * push
      if (movingUp) nz += (pg > 0.01 ? pz / pg : 0) * push
    }
    for (const other of men) {
      if (other === m) continue
      const ox = nx - other.x, oz = nz - other.z, og = Math.hypot(ox, oz)
      if (og < 0.85) {
        const push = (0.85 - og) * 0.5
        nx += (og > 0.01 ? ox / og : 1) * push
        if (movingUp) nz += (og > 0.01 ? oz / og : 0) * push
      }
    }

    if (!movingUp) {
      nz = clamp(nz, tz - TRENCH_HALF_W + 0.48, tz + TRENCH_HALF_W - 0.48)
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

    // 5. Fire staggered shots when aimed at a clear target across no man's land.
    m.reload = Math.max(0, m.reload - dt)
    m.aiming = !!threat && m.speed < 2.2
    if (threat && m.aiming && m.reload <= 0 && Math.abs(wrap(look - m.aim)) < 0.24) {
      m.reload = 1.55 + random() * 1.15
      shots.push({ soldierIndex: m.index, targetIndex: bestIdx })
    }
  }
  return shots
}
