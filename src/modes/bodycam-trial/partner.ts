import { FOOTPRINT } from './asylum.ts'
import { Patrol, type Player } from './partnerBrain.ts'

interface Point { x: number; z: number }
interface Contact { root: { visible: boolean; position: Point & { y: number } }; alive: boolean }

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

// Feet stay inside the same lane as the player, inset for the reaching arm.
const side = FOOTPRINT.x - 0.22
const far = FOOTPRINT.far + 0.22, near = FOOTPRINT.near - 0.22

/** Player yaw zero looks down -Z. The character clips face +Z. */
export class Partner {
  x = 0
  z = 0
  heading = 0
  aim = 0
  speed = 0
  target: Contact | null = null
  private flank = -1
  readonly patrol = new Patrol()
  backpedal = false
  private goalX = 0
  private goalZ = 0

  private readonly tracks = new WeakMap<Contact, Point & { frame: number; closing: number }>()
  private frame = 0

  constructor(player: Player) {
    this.formation(player, [])
    this.x = this.goalX
    this.z = this.goalZ
    this.heading = this.aim = Math.PI + player.yaw
  }

  // Give the torch time to turn before a runner reaches the wearer. Measure
  // the zombie's own travel so walking toward a still body never counts.
  private chargeLead(contact: Contact, dx: number, dz: number, range: number, dt: number) {
    const { x, z } = contact.root.position
    let track = this.tracks.get(contact)
    if (!track) {
      track = { x, z, frame: this.frame, closing: 0 }
      this.tracks.set(contact, track)
    }
    const travelX = track.x - x, travelZ = track.z - z
    const step = Math.hypot(travelX, travelZ)
    const inward = range > 0 ? (travelX * dx + travelZ * dz) / range : 0
    // Drop stale samples after an absence or a jump between spawn points.
    if (track.frame !== this.frame - 1 || step > dt * 5) track.closing = 0
    else if (dt > 0) {
      const speed = inward > 0.85 * step ? inward / dt : 0
      track.closing += (speed - track.closing) * (1 - Math.exp(-11 * dt))
    }
    track.x = x
    track.z = z
    track.frame = this.frame
    // Up to 0.8 s of travel, easing in above a shamble.
    return 0.8 * track.closing * clamp((track.closing - 2) / 1.1, 0, 1)
  }

  // Score both shoulders and a trailing position. Prefer the current side
  // until a wall, a closing zombie or the player's firing line displaces us.
  private formation({ position: p, yaw }: Player, contacts: readonly Contact[]) {
    const c = Math.cos(yaw), s = Math.sin(yaw)
    let best = Infinity, chosen = this.flank
    for (const lead of [this.patrol.lead, -1.15]) {
      for (const sign of [-1, 1]) {
        const x = clamp(p.x + sign * 1.23 * c - lead * s, -side, side)
        const z = clamp(p.z - sign * 1.23 * s - lead * c, far, near)
        const dx = x - p.x, dz = z - p.z
        const across = Math.abs(c * dx - s * dz)
        let cost = (lead < 0 ? 0.9 : 0) + (sign === this.flank ? 0 : 0.6)
        cost += 4 * Math.max(0, 1.1 - Math.hypot(dx, dz))
        if (dx * s + dz * c < 0) cost += 4 * Math.max(0, 0.95 - across)
        for (const { alive, root } of contacts) {
          if (!alive || !root.visible) continue
          cost += 2 * Math.max(0, 1.3 - Math.hypot(x - root.position.x, z - root.position.z))
        }
        if (cost < best) {
          best = cost
          this.goalX = x
          this.goalZ = z
          chosen = sign
        }
      }
    }
    this.flank = chosen
  }

  // A clear destination on the opposite shoulder still puts the straight
  // path through the sights. Drop back on this side, cross behind the player
  // and only then move up. Re-evaluate in the player's frame on every step.
  private passBehind(p: Point, s: number, c: number) {
    const across = (this.x - p.x) * c - (this.z - p.z) * s
    const back = (this.x - p.x) * s + (this.z - p.z) * c
    const goal = (this.goalX - p.x) * c - (this.goalZ - p.z) * s
    const toward = Math.sign(goal)
    const clearance = 1.04 // just outside the 1.02 m player detour
    if (Math.abs(goal) < 0.5 || across * toward >= clearance) return
    if (across * toward >= 0 && back <= 0) return

    // Follow a short arc around the player's back. A waypoint 34 degrees
    // ahead keeps the chord outside the normal player avoidance radius.
    const angle = Math.min(Math.PI / 2, Math.atan2(across * toward, back) + 0.59)
    const lateral = toward * 1.3 * Math.sin(angle), depth = 1.3 * Math.cos(angle)
    const x = clamp(p.x + lateral * c + depth * s, -side, side)
    const z = clamp(p.z - lateral * s + depth * c, far, near)
    // Project the clamped waypoint onto the current radius. If the wall
    // cuts the path inside the clearance circle, hold on this side.
    const radius = Math.hypot(across, back)
    const projection = (x - p.x) * (this.x - p.x) + (z - p.z) * (this.z - p.z)
    if (projection > clearance * radius) {
      this.goalX = x
      this.goalZ = z
    } else if (radius <= 2.1) {
      this.goalX = this.x
      this.goalZ = this.z
    }
  }

  /** Follow the player without pushing their camera. Returns true once on
   * acquiring a rear threat, with a radio cooldown across rapid retargets. */
  update(dt: number, player: Player, contacts: readonly Contact[], time: number, asylum = true) {
    const p = player.position, sx = Math.sin(player.yaw), cz = Math.cos(player.yaw)
    const previous = this.target
    this.frame++
    let best = Infinity, bestCurrent = Infinity, behind = false, downrange = false
    this.target = null
    for (const contact of contacts) {
      const { alive, root } = contact
      if (!alive || !root.visible) continue
      const dx = root.position.x - p.x, dz = root.position.z - p.z
      const range = Math.hypot(dx, dz)
      const back = dx * sx + dz * cz
      const rear = back > range * 0.35
      // Distant arrivals behind us stay unnoticed until they close in.
      if (range > (rear ? 3.4 : 8.5)) continue
      if (back < -0.9 * range) downrange = true
      // A flanker right on the torch arm is an immediate threat to the pair.
      const gap = Math.hypot(root.position.x - this.x, root.position.z - this.z)
      const bias = (contact === previous ? 0.75 : 0) + (rear ? 0.5 : 0)
      const current = Math.min(range, gap + 1.35) - bias
      // A forecast never beats an actual grab. Keep the usual choice
      // between two runners that are both about to arrive.
      const lead = this.chargeLead(contact, dx, dz, range, dt)
      const score = Math.min(current, Math.max(1.2, range - lead - bias))
      if (score < best || (score === best && current < bestCurrent)) {
        bestCurrent = current
        best = score
        this.target = contact
        behind = rear
      }
    }

    const threat = this.target?.root.position
    this.patrol.update(dt, time, this, player, threat, previous !== this.target, behind, asylum)
    if (this.patrol.mode === 'check' || this.patrol.mode === 'wait') {
      this.goalX = this.x
      this.goalZ = this.z
    } else {
      this.formation(player, contacts)
      if (threat) {
        // Give ground as a walker closes on the chosen shoulder. Measure
        // from the formation slot so stepping back doesn't cancel the move.
        const tx = this.goalX - threat.x, tz = this.goalZ - threat.z
        const forward = (p.x - threat.x) * sx + (p.z - threat.z) * cz
        const retreat = clamp(2.4 - Math.hypot(tx, tz), 0, 1.2)
        if (forward > 0 && (p.x - this.goalX) * sx + (p.z - this.goalZ) * cz > 0) {
          this.goalX = clamp(this.goalX + retreat * sx, -side, side)
          this.goalZ = clamp(this.goalZ + retreat * cz, far, near)
        }
      }
      if (downrange) this.passBehind(p, sx, cz)
    }
    const dx = this.goalX - this.x, dz = this.goalZ - this.z
    const distance = Math.hypot(dx, dz)
    const step = Math.min(4.15 * dt, distance * (1 - Math.exp(-4.5 * dt)))
    let x = this.x + dx * step / (distance || 1)
    let z = this.z + dz * step / (distance || 1)
    // When the straight path crosses the player's next step, choose a
    // short detour with room to pass. Constrain the detour to the same
    // speed as a catch-up jog, even if the player lunges into a corner.
    const px = p.x + player.velocity.x * 0.2, pz = p.z + player.velocity.z * 0.2
    if (Math.hypot(x - px, z - pz) < 1.02 || Math.hypot(x - p.x, z - p.z) < 0.82) {
      let cost = Infinity
      for (let i = 0; i < 16; i++) {
        const angle = i * Math.PI / 8
        const ax = clamp(this.x + 0.68 * Math.cos(angle), -side, side) - this.x
        const az = clamp(this.z + 0.68 * Math.sin(angle), far, near) - this.z
        const gap = Math.hypot(this.x + ax - px, this.z + az - pz)
        const rank = Math.hypot(dx - ax, dz - az) + 5 * Math.max(0, 1.14 - gap)
        if (rank < cost) {
          cost = rank
          const scale = Math.min(1, dt * 4.15 / 0.68)
          x = this.x + ax * scale
          z = this.z + az * scale
        }
      }
    }
    x = clamp(x, -side, side)
    z = clamp(z, far, near)
    const moved = Math.hypot(x - this.x, z - this.z)
    this.speed = dt > 0 ? moved / dt : 0
    const look = threat ? Math.atan2(threat.x - x, threat.z - z)
      : this.patrol.look
    const travel = Math.atan2(x - this.x, z - this.z)
    this.backpedal = !!threat && this.speed > 0.55 && Math.cos(travel - look) < -0.7
    const face = this.speed > 0.55 ? travel + (this.backpedal ? Math.PI : 0) : look
    this.heading += clamp(wrap(face - this.heading), -4.6 * dt, 4.6 * dt)
    const reach = this.heading + clamp(wrap(look - this.heading), -1.05, 1.05)
    this.aim += clamp(wrap(reach - this.aim), -6.2 * dt, 6.2 * dt)
    this.x = x
    this.z = z

    return this.patrol.line?.kind === 'behind'
  }
}

/** Place overlapping discs down the torch's local +Z axis. Geometric spacing
 * keeps the overlap constant as the cone widens. Weight by the log interval
 * so changing the sample budget doesn't change the total scattered light. */
export function partnerHaze(angle: number, range: number, quality: string) {
  const count = quality === 'low' ? 20 : 28
  const start = 0.14
  const step = Math.log(range / start) / count
  const slope = Math.tan(angle)
  const discs = Array.from({ length: count }, (_, i) => {
    const z = start * Math.exp(step * (i + 0.5))
    return { z, radius: z * slope }
  })
  return { discs, step, slope }
}
