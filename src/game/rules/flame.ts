// The flamethrower (plan Step 41): plain rules, tested. A short cone of burning fuel: anything in it takes damage
// and catches fire. A burning zombie burns for a few seconds, panics (faster, lurching), and sets alight any
// zombie it touches. Fuel instead of a magazine; racks and ammo boxes don't refill it.

/** Tim: reach, cone, damage, burning, spreading, and fuel use. */
export const FLAME = {
  /** Reach (m) and the cone's half-angle (degrees). */
  range: 7, cone: 13,
  /** Damage a second to anything in the cone. */
  dps: 70,
  /** Seconds a zombie burns, and the damage a second while it does. */
  burn: 4, burnDps: 32,
  /** Burning zombies set alight others closer than this (m)... at this chance a second of touching. */
  spread: 0.9, spreadChance: 2.5,
  /** After burning out, a zombie can't catch again from another for this long (s): fires don't pass round a huddle for ever. */
  immune: 5,
  /** A burning zombie's pace (panic), and how much its heading lurches (radians). */
  panic: 1.4, lurch: 0.8,
  /** Fuel used a second while firing (the gun's `mag` is its tank). */
  fuelPerSec: 20,
}

export interface P2 { x: number; z: number }
export interface P3 { x: number; y: number; z: number }

/** Is `p` inside the cone from `o` along unit `dir`, out to `range`? Returns the distance, or -1. */
export function inCone(o: P3, dir: P3, p: P3, range = FLAME.range, coneDeg = FLAME.cone): number {
  const dx = p.x - o.x, dy = p.y - o.y, dz = p.z - o.z
  const d = Math.hypot(dx, dy, dz)
  if (d > range || d < 1e-6) return d < 1e-6 ? 0 : -1
  const along = (dx * dir.x + dy * dir.y + dz * dir.z) / d
  // a little wider close in: the gush spreads at the nozzle too
  const half = (coneDeg + 25 * Math.max(0, 1 - d / 2)) * Math.PI / 180
  return along >= Math.cos(half) ? d : -1
}

/** Who is burning, and for how long. Keys are whatever identifies a zombie. */
export class Burns<K> {
  readonly left = new Map<K, number>()
  private out = new Map<K, number>()
  /** Set alight (the flamethrower itself always lights; `spread` fire doesn't relight one just burnt out). */
  ignite(k: K, spread = false): void {
    if (spread && (this.out.get(k) ?? 0) > 0) return
    this.left.set(k, FLAME.burn)
  }
  burning(k: K): boolean { return (this.left.get(k) ?? 0) > 0 }
  /** A frame: burn down, spread between those `pos` says are touching. Returns the damage each burning one takes. */
  update(dt: number, pos: (k: K) => P2 | null, all: Iterable<K>, rnd: () => number = Math.random): Map<K, number> {
    const hurt = new Map<K, number>()
    for (const [k, t] of this.out) { if (t - dt <= 0) this.out.delete(k); else this.out.set(k, t - dt) }
    const burning = [...this.left.keys()]
    for (const k of burning) {
      const t = (this.left.get(k) ?? 0) - dt
      const p = pos(k)
      if (t <= 0 || !p) { this.left.delete(k); if (p) this.out.set(k, FLAME.immune); continue }
      this.left.set(k, t)
      hurt.set(k, FLAME.burnDps * dt)
      for (const o of all) {
        if (o === k || this.burning(o)) continue
        const q = pos(o)
        if (q && Math.hypot(q.x - p.x, q.z - p.z) < FLAME.spread && rnd() < FLAME.spreadChance * dt) this.ignite(o, true)
      }
    }
    return hurt
  }
  clear(): void { this.left.clear(); this.out.clear() }
}
