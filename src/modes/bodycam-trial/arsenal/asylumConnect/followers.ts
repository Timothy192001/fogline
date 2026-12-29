import type { Partner } from '../../partner.ts'
import { advance, ZOMBIE, type Viewer, type Zombie } from '../../zombieBrain.ts'
import { walk, type Foot, type Navigation } from './navigation.ts'

type Contact = Parameters<Partner['update']>[2][number]
type Player = Parameters<Partner['update']>[1] & { position: Foot }
const rotate = (a: number, b: number, limit: number) =>
  a + Math.max(-limit, Math.min(limit, Math.atan2(Math.sin(b - a), Math.cos(b - a))))

export function follow(mind: Partner, feet: Foot, player: Player, contacts: readonly Contact[],
  time: number, dt: number, nav: Navigation) {
  const p = player.position
  let threat: Contact | null = null, range = 8.5
  for (const contact of contacts) {
    const at = contact.root.position
    if (!contact.alive || !contact.root.visible) continue
    const distance = Math.hypot(at.x - p.x, at.z - p.z)
    if (distance < range && nav.clear(feet, at) && nav.clear(p, at)) {
      threat = contact
      range = distance
    }
  }
  const target = threat?.root.position
  const rear = !!target && (target.x - p.x) * Math.sin(player.yaw) + (target.z - p.z) * Math.cos(player.yaw) > range * 0.35
  mind.patrol.update(dt, time, feet, player, target, mind.target !== threat, rear, false)
  mind.target = threat

  const aim = nav.route(feet, p)
  const dx = aim.x - feet.x, dz = aim.z - feet.z, distance = Math.hypot(dx, dz)
  // Close up at corners but leave the player's field of fire clear in the open.
  const gap = aim === p ? 1.35 : 0
  const step = Math.min(4.15 * dt, (distance - gap) * (1 - Math.exp(-5 * dt)))
  const x = feet.x, z = feet.z
  walk(nav.map, feet, dx * step / (distance || 1), dz * step / (distance || 1), feet)
  mind.x = feet.x
  mind.z = feet.z
  mind.speed = Math.hypot(feet.x - x, feet.z - z) / (dt || 1)
  const travel = Math.atan2(feet.x - x, feet.z - z)
  const look = target ? Math.atan2(target.x - feet.x, target.z - feet.z)
    : aim === p ? mind.patrol.look : travel
  mind.backpedal = mind.speed > 0.55 && Math.cos(travel - look) < -0.7
  mind.heading = rotate(mind.heading, mind.speed > 0.55 && !mind.backpedal ? travel : look, 4.6 * dt)
  mind.aim = rotate(mind.aim, rotate(mind.heading, look, 1.05), 6.2 * dt)
}

const alone: Zombie[] = []

export function pursue(mind: Zombie, feet: Foot, player: Foot, viewer: Viewer, contacts: readonly Contact[],
  dt: number, nav: Navigation, local: Viewer) {
  const aim = nav.route(feet, player)
  const dx = aim.x - feet.x, dz = aim.z - feet.z
  const distance = Math.hypot(dx, dz)
  // Run the existing turn, stagger, strike and gait simulation about a local
  // origin so its starting-lane clamp never snaps an actor back to spawn.
  // Intermediate waypoints must never count as a reachable swipe target.
  const scale = aim === player ? 1 : Math.max(1, 4.5 / (distance || 1))
  local.x = dx * scale
  local.z = dz * scale
  if (aim !== player && !distance) local.z = 5
  local.fx = viewer.fx
  local.fz = viewer.fz
  mind.x = mind.z = 0
  const hit = advance(mind, local, alone, dt)
  let mx = mind.x, mz = mind.z
  if (aim !== player) {
    // Follow the safe line around tight jambs even during a sprint turn.
    const step = Math.min(mind.speed * dt, distance) / (distance || 1)
    mx += dx * step - Math.sin(mind.heading) * mind.speed * dt
    mz += dz * step - Math.cos(mind.heading) * mind.speed * dt
  }
  for (const { root, alive } of contacts) {
    const at = root.position
    if (!alive || at === feet || Math.abs(at.y - feet.y) > 0.5) continue
    const x = feet.x + mx - at.x, z = feet.z + mz - at.z
    const d = Math.hypot(x, z)
    if (d >= ZOMBIE.space || d < 0.001) continue
    const push = Math.min(dt * 1.5, ZOMBIE.space - d) / d
    mx += x * push
    mz += z * push
  }
  walk(nav.map, feet, mx, mz, feet)
  mind.x = feet.x
  mind.z = feet.z
  return hit && aim === player
}
