// The strip of cratered ground between the home trench and the next line.
// Advance north to the ladder, then fight back down the 108 m trench.
import { advance, ZOMBIE, type Viewer, type Zombie } from '../bodycam-trial/zombieBrain.ts'
import { clamp, type Field } from './assault.ts'
import { START, TRENCH } from './layout.ts'
import { random } from './line.ts'

export const MUSTER = { x: -14, z: -104, yaw: Math.PI }
export const POSTS = [
  { x: -14, z: -88 }, { x: -9, z: -72 }, { x: -18, z: -56 },
  { x: -12, z: -40 }, { x: -16, z: -24 }, { x: -9, z: -6 },
]
export const LIP = { x: -2.1, z: START.z }
export const ranks = (post: number) => 15 + post
export const FIELD_TOTAL = POSTS.reduce((n, _, i) => n + ranks(i), 0)
export const FIELD_MAX = ranks(POSTS.length - 1)
export const LEFT = -23.65, RIGHT = -3.95
export const FIELD_START = -109, FIELD_END = 15
export const CAPTURE = 3.5

// Break up the ranks across the width of the field, with space for a full
// stride even when two neighbours start at the same depth.
export function reinforcement(post: number, i: number) {
  const rand = random(113 + post * 3919 + i * 1537)
  const row = Math.floor(i / 5)
  const x = LEFT + 1.9 + (i % 5) * 3.95 + (rand() - 0.5) * 2.2
  const z = POSTS[post].z + (post ? 1.5 : -5) + row * 3 + rand() * 1.8
  return { x, z, heading: Math.PI + (rand() - 0.5) * 1.6 }
}

// Advance in the same relative frame as a charge in the trench. There are
// no traverses here. Follow the ground and slow down in the actual wire.
export function rush(o: Zombie, target: Viewer, others: readonly Zombie[], field: Field, dt: number, viewer = target) {
  if (dt <= 0 || o.mode === 'dead' || o.mode === 'waiting') return false
  const { x, z } = o
  o.x = o.z = 0
  const landed = advance(o, { x: target.x - x, z: target.z - z, fx: 0, fz: 0 }, [], dt)
  const k = field.slow(x, z)
  o.x = x + o.x * k
  o.z = z + o.z * k
  for (const other of others) {
    if (other === o || other.mode === 'dead' || other.mode === 'waiting') continue
    const dx = o.x - other.x, dz = o.z - other.z
    const d2 = dx * dx + dz * dz
    if (d2 >= ZOMBIE.space ** 2 || d2 < 1e-10) continue
    const push = ZOMBIE.space / Math.sqrt(d2) - 1
    o.x += dx * push
    o.z += dz * push
  }
  o.x = clamp(o.x, LEFT, RIGHT)
  o.z = clamp(o.z, FIELD_START, FIELD_END)
  // Another rank can push a runner past its target, even while the runner
  // is occupied with a rifleman. Keep it out of the wearer's chest.
  const gap = (viewer.x - o.x) ** 2 + (viewer.z - o.z) ** 2
  if (gap < ZOMBIE.hold ** 2 - 1e-6 && gap < (viewer.x - x) ** 2 + (viewer.z - z) ** 2) {
    o.x = x
    o.z = z
  }
  const dx = target.x - o.x, dz = target.z - o.z
  return landed && dx * dx + dz * dz < ZOMBIE.touch ** 2 &&
    Math.sin(o.heading) * dx + Math.cos(o.heading) * dz > 0
}

const ease = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x))

/** Lift both boots over the sacks before dropping past the fire step. */
export function vault(t: number, fromZ: number) {
  return {
    x: LIP.x + (START.x - LIP.x) * ease((t - 0.12) / 0.64),
    z: fromZ + (START.z - fromZ) * ease(t / 0.55),
    y: TRENCH.ground + 0.83 * ease(t / 0.32) - 2.83 * ease((t - 0.62) / 0.38),
  }
}

// Two loose, staggered files. Leave the centre open for the wearer.
export const FILES = [-22, -19.8, -17.4, -15.6, -12.35, -10.45, -7.5, -5.2]
const LEADS = [4.8, 1.6, 5.3, 2.1, 2.75, 6.2, 2.9, 5.5]
export function station(index: number, z: number) {
  return { x: FILES[index], z: clamp(z + LEADS[index], FIELD_START + 1, FIELD_END - 1) }
}

interface Point { x: number; z: number; y?: number }

export function bearing(viewer: Viewer, goal: Point) {
  const x = goal.x - viewer.x, z = goal.z - viewer.z
  const ahead = viewer.fx * x + viewer.fz * z
  const right = viewer.fx * z - viewer.fz * x
  if (ahead < -Math.abs(right)) return '↓'
  if (Math.abs(right) < ahead * 0.4) return '↑'
  return right > 0 ? '→' : '←'
}

/** Riflemen leave a generous lane. For the wearer's actual ray, let a shot
 * skim a shoulder or pass over someone standing down in a crater. */
export function screens(a: Point, b: Point, friendly: Point) {
  const dx = b.x - a.x, dz = b.z - a.z
  const u = ((friendly.x - a.x) * dx + (friendly.z - a.z) * dz) / (dx * dx + dz * dz || 1)
  if (u <= 0 || u >= 1) return false
  let radius = 0.43
  if (a.y !== undefined && b.y !== undefined && friendly.y !== undefined) {
    const height = a.y + u * (b.y - a.y) - friendly.y
    if (height < 0 || height > 1.8) return false
    radius = height > 1.48 ? 0.14 : 0.23
  }
  return (a.x + u * dx - friendly.x) ** 2 + (a.z + u * dz - friendly.z) ** 2 < radius ** 2
}
