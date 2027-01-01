import { advance, ZOMBIE, type Viewer, type Zombie } from '../bodycam-trial/zombieBrain.ts'
import { move, STEPS, TREADS, TRENCH, WALLS, type Rect } from './layout.ts'
import { BAYS, EXITS, SHELTERS } from './line.ts'

interface Point { x: number; z: number }

// The trench is one continuous path. Keep a point on each side of a turn
// and opposite each side entrance so a chase can start or finish in a dugout.
const route: Point[] = []
const doors = [...SHELTERS, ...EXITS].sort((a, b) => b - a)
for (const z of BAYS) {
  const near = z + 3.1, far = z - 7.1
  if (z !== BAYS[0]) route.push({ x: 1.9, z: near })
  route.push({ x: 0.4, z: near })
  for (const door of doors) {
    if (door < near && door > far) route.push({ x: 0.4, z: door })
  }
  route.push({ x: 0.4, z: far })
  if (z !== BAYS[BAYS.length - 1]) route.push({ x: 1.9, z: far })
}

const walls = WALLS.map(w => ({
  x0: Math.min(w.x0, w.x1), x1: Math.max(w.x0, w.x1),
  z0: Math.min(w.z0, w.z1), z1: Math.max(w.z0, w.z1),
}))

// Steering leaves clearance even at a corner. The eight-point body in
// layout.move can approach a corner diagonally, so pad by its inscribed square.
const margin = TRENCH.radius / Math.SQRT2
const obstacles = [...walls, ...STEPS, ...TREADS].map(r => ({
  x0: r.x0 - margin, x1: r.x1 + margin, z0: r.z0 - margin, z1: r.z1 + margin,
}))

/** Separating axes of a line segment and an axis-aligned rectangle. */
function clear(a: Point, b: Point, blocks: readonly Rect[]): boolean {
  const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x)
  const minZ = Math.min(a.z, b.z), maxZ = Math.max(a.z, b.z)
  const dx = b.x - a.x, dz = b.z - a.z
  for (const r of blocks) {
    if (maxZ < r.z0 || minZ > r.z1 || maxX < r.x0 || minX > r.x1) continue
    const centre = (r.x0 + r.x1 - 2 * a.x) * dz - (r.z0 + r.z1 - 2 * a.z) * dx
    if (Math.abs(centre) <= Math.abs(dz) * (r.x1 - r.x0) + Math.abs(dx) * (r.z1 - r.z0)) return false
  }
  return true
}

/** A shot can clear the footboards but cannot cut across a traverse. */
export function clearShot(from: Point, to: Point): boolean {
  return clear(from, to, walls)
}

function nearest(at: Point): number {
  let best = Infinity, index = 0
  for (let i = 0; i < route.length; i++) {
    const p = route[i], distance = (p.x - at.x) ** 2 + (p.z - at.z) ** 2
    if (distance < best && clear(at, p, obstacles)) {
      best = distance
      index = i
    }
  }
  return index
}

function pursue(o: Zombie, viewer: Viewer): Viewer {
  const dx = viewer.x - o.x, dz = viewer.z - o.z
  // At arm's length a hand can reach past a tread even when the body
  // couldn't take another step. Solid earth still blocks the swipe.
  const touching = dx * dx + dz * dz < ZOMBIE.touch ** 2 && clearShot(o, viewer)
  if (touching || clear(o, viewer, obstacles)) return { x: dx, z: dz, fx: viewer.fx, fz: viewer.fz }

  let i = nearest(o)
  const end = nearest(viewer), step = Math.sign(end - i)
  while (i !== end && clear(o, route[i + step], obstacles)) i += step
  const x = route[i].x - o.x, z = route[i].z - o.z
  // Borrow the direction of the next turn, never its distance. Otherwise
  // the zombie tries to swipe a waypoint instead of running round it.
  const scale = Math.max(1.5, Math.hypot(dx, dz)) / Math.max(1e-6, Math.hypot(x, z))
  return { x: x * scale, z: z * scale, fx: 0, fz: 0 }
}

/** Run the original shamble, charge, flinch and swipe in a local frame.
 * One frame's displacement fits inside the trial's corridor bounds. Apply
 * body separation and walls in the actual trench after translating back. */
export function moveInfected(o: Zombie, viewer: Viewer, others: readonly Zombie[], dt: number): boolean {
  if (dt <= 0 || o.mode === 'waiting' || o.mode === 'dead') return false
  const target = pursue(o, viewer)
  const x = o.x, z = o.z
  o.x = o.z = 0
  const hit = advance(o, target, [], dt)
  o.x += x
  o.z += z
  for (const other of others) {
    if (other === o || other.mode === 'dead' || other.mode === 'waiting') continue
    const dx = o.x - other.x, dz = o.z - other.z
    const d2 = dx * dx + dz * dz
    if (d2 >= ZOMBIE.space ** 2 || d2 < 1e-10) continue
    const push = ZOMBIE.space / Math.sqrt(d2) - 1
    o.x += dx * push
    o.z += dz * push
  }
  const next = move(x, z, o.x, o.z)
  // The back rank can push a swiping zombie sideways. Never let that push
  // squeeze it into the camera, even against a dugout wall.
  function closer(p: Point, radius: number) {
    const gap = (next.x - p.x) ** 2 + (next.z - p.z) ** 2
    return gap < radius * radius - 1e-6 && gap < (x - p.x) ** 2 + (z - p.z) ** 2
  }
  const pinned = closer(viewer, ZOMBIE.hold) || others.some(other => other !== o &&
    other.mode !== 'dead' && other.mode !== 'waiting' && closer(other, 0.45))
  o.x = pinned ? x : next.x
  o.z = pinned ? z : next.z
  const dx = viewer.x - o.x, dz = viewer.z - o.z
  return hit && Math.hypot(dx, dz) < ZOMBIE.touch &&
    Math.sin(o.heading) * dx + Math.cos(o.heading) * dz > 0 && clearShot(o, viewer)
}
