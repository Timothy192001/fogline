// The Storm Coil (plan Step 43): plain rules, tested. A brass and glass coil gun on a backpack battery. Each shot
// throws an arc at the zombie nearest your aim; from it the arc jumps to the nearest zombie it hasn't touched, up to
// `jumps` bodies, losing a little at each jump. What it kills is fried and crumbles to ash.

export interface CoilStats {
  /** Reach of the first arc (m) and how far off the aim it will still find a body (degrees). */
  range: number
  aimCone: number
  /** Bodies one shot can reach (the first included), and how far each jump can go (m). */
  jumps: number
  jumpRange: number
  /** Damage to the first body; each jump keeps this share. */
  damage: number
  keep: number
}

/** Tim: the gun's arcs, plain and after the Armourer's Bench ("more jumps, bigger arcs"). */
export const COIL = {
  base: { range: 32, aimCone: 9, jumps: 5, jumpRange: 7, damage: 420, keep: 0.82 } as CoilStats,
  upgraded: { range: 40, aimCone: 11, jumps: 8, jumpRange: 10, damage: 700, keep: 0.86 } as CoilStats,
  /** Seconds the arcs and their light stay on screen after a shot. */
  show: 0.16,
  /** Light: brightness and reach of the blue-white flicker. */
  light: 9, lightRange: 16,
  /** A body it kills crumbles: seconds until it sinks away. */
  crumble: 1.2,
  /** How loud a shot is ([radius m, loudness 0..1], as NOISE in events.ts). */
  noise: [90, 0.8] as [number, number],
}

export interface Body { x: number; y: number; z: number; alive: boolean }

/** The bodies one shot reaches, in order (indices into `list`), and the damage each takes.
 *  (ox, oy, oz) the muzzle, (dx, dy, dz) the aim (unit). */
export function chain(list: Body[], ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, s: CoilStats): { order: number[]; damage: number[] } {
  const cos = Math.cos((s.aimCone * Math.PI) / 180)
  // the first: inside the cone, best lined up with the aim (closer breaks ties)
  let first = -1, best = -Infinity
  for (let i = 0; i < list.length; i++) {
    const b = list[i]
    if (!b.alive) continue
    const vx = b.x - ox, vy = b.y - oy, vz = b.z - oz
    const d = Math.hypot(vx, vy, vz)
    if (d > s.range || d < 1e-6) continue
    const c = (vx * dx + vy * dy + vz * dz) / d
    if (c < cos) continue
    const score = c - d * 0.002
    if (score > best) { best = score; first = i }
  }
  const order: number[] = [], damage: number[] = []
  if (first < 0) return { order, damage }
  const used = new Set<number>([first])
  order.push(first); damage.push(s.damage)
  let at = first
  while (order.length < s.jumps) {
    let next = -1, nd = Infinity
    const a = list[at]
    for (let i = 0; i < list.length; i++) {
      if (used.has(i) || !list[i].alive) continue
      const d = Math.hypot(list[i].x - a.x, list[i].y - a.y, list[i].z - a.z)
      if (d <= s.jumpRange && d < nd) { nd = d; next = i }
    }
    if (next < 0) break
    used.add(next)
    order.push(next)
    damage.push(damage[damage.length - 1] * s.keep)
    at = next
  }
  return { order, damage }
}

/** A jagged bolt from a to b: `n` points, the inner ones pushed off the line by up to `jag` × the length.
 *  `rnd` returns 0..1 (pass Math.random, or a seeded one in tests). Flat array x, y, z, ... */
export function bolt(ax: number, ay: number, az: number, bx: number, by: number, bz: number, n: number, jag: number, rnd: () => number): number[] {
  const L = Math.hypot(bx - ax, by - ay, bz - az)
  const out: number[] = []
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1)
    const off = i === 0 || i === n - 1 ? 0 : jag * L * Math.sin(Math.PI * t)
    out.push(ax + (bx - ax) * t + (rnd() - 0.5) * 2 * off, ay + (by - ay) * t + (rnd() - 0.5) * 2 * off, az + (bz - az) * t + (rnd() - 0.5) * 2 * off)
  }
  return out
}
