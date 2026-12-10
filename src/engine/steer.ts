// Bot basics: steering and target picking. Pure (no Three.js), so it runs in node tests.
// Same ideas as Elemental Bastions' sim.ts / brain.ts (seek a goal, keep apart from friends, pick the
// best-scored target), without the samurai rules.

export interface Agent {
  x: number
  z: number
  /** Body radius (m). */
  r: number
}

/** Unit direction from a to b (0,0 if on top of each other) and the distance. */
export function toward(ax: number, az: number, bx: number, bz: number): [number, number, number] {
  const dx = bx - ax, dz = bz - az
  const d = Math.hypot(dx, dz)
  return d < 1e-6 ? [0, 0, 0] : [dx / d, dz / d, d]
}

/**
 * Push apart from nearby agents (a gentle sideways shove, strongest when overlapping).
 * Returns an (x, z) velocity to add.
 */
export function separate(me: Agent, others: readonly Agent[], strength = 2.5): [number, number] {
  let sx = 0, sz = 0
  for (const o of others) {
    if (o === me) continue
    const dx = me.x - o.x, dz = me.z - o.z
    const min = me.r + o.r + 0.15
    const d2 = dx * dx + dz * dz
    if (d2 > min * min || d2 < 1e-8) continue
    const d = Math.sqrt(d2)
    const push = (min - d) / min
    sx += (dx / d) * push * strength
    sz += (dz / d) * push * strength
  }
  return [sx, sz]
}

/** Wander a little around a straight path (each agent has its own `seed`) so a crowd doesn't walk in lines. */
export function weave(t: number, seed: number, amount = 0.35): number {
  return Math.sin(t * 0.7 + seed * 12.9898) * amount + Math.sin(t * 1.9 + seed * 78.233) * amount * 0.4
}

/**
 * Pick the best target: lowest score wins (distance, plus whatever `extra` adds, e.g. a penalty
 * for targets already chosen by others). Returns the index or -1.
 */
export function pickTarget<T extends { x: number; z: number }>(
  from: { x: number; z: number },
  list: readonly T[],
  maxDist: number,
  extra: (t: T, d: number) => number = () => 0,
): number {
  let best = -1, bestScore = Infinity
  for (let i = 0; i < list.length; i++) {
    const t = list[i]
    const d = Math.hypot(t.x - from.x, t.z - from.z)
    if (d > maxDist) continue
    const s = d + extra(t, d)
    if (s < bestScore) { bestScore = s; best = i }
  }
  return best
}

/** Turn an angle toward a goal angle by at most `rate` radians (shortest way round). */
export function turnToward(a: number, goal: number, rate: number): number {
  let d = goal - a
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return a + Math.max(-rate, Math.min(rate, d))
}
