// Gas (plan Steps 51-52): plain rules, tested. A Gasbag bursts into a cloud that hangs for a while and hurts the
// living (the dead don't breathe); a gas round rolls a wide cloud in with the fog. A gas mask keeps it out.

/** Tim: gas numbers. Metres, seconds, health a second. */
export const GAS = {
  /** A burst Gasbag's cloud: how wide it gets, how fast it spreads, how long it hangs, how fast it thins at the end. */
  cloud: { radius: 4.2, grow: 1.1, life: 10, fade: 2.5, height: 2.6 },
  /** Damage a second at the thick of it (thinner toward the edge), and coughing: seconds between coughs [thick, thin]. */
  dps: 7, cough: [1.1, 2.6] as [number, number],
  /** Aim sway in gas (radians a frame at full strength). */
  sway: 0.0016,
  /** The Gasbag bursts when it gets this close to someone (m), as well as when it dies. */
  reach: 1.4,
  /** The gas mask (Step 52) lets this share through. */
  mask: 0,
  /** The simulator: seconds a player stands in a burst beside them before stepping out. */
  sim: 3,
}

export interface Cloud { x: number; z: number; t: number; r?: number; life?: number }

/** The cloud's radius `t` s after it burst. */
export function cloudRadius(t: number, r = GAS.cloud.radius): number {
  return r * Math.min(1, 0.25 + t / GAS.cloud.grow)
}

/** How thick a cloud is (0..1) overall, `t` s after it burst (thins away over its last seconds). */
export function cloudThickness(t: number, life = GAS.cloud.life): number {
  if (t < 0 || t >= life) return 0
  return Math.min(1, (life - t) / GAS.cloud.fade)
}

/** How much gas is at (x, z, y) from all the clouds (0..1): thickest in the middle, nothing above the cloud. */
export function gasAt(clouds: Cloud[], x: number, z: number, y = 1.5): number {
  let g = 0
  for (const c of clouds) {
    const r = cloudRadius(c.t, c.r), d = Math.hypot(x - c.x, z - c.z)
    if (d >= r || y > GAS.cloud.height + 1) continue
    g = Math.max(g, cloudThickness(c.t, c.life) * Math.min(1, 1.3 * (1 - d / r)))
  }
  return g
}

/** Damage a second breathing gas of strength `g` (a mask on: almost none). */
export function gasDamage(g: number, masked = false): number {
  return GAS.dps * g * (masked ? GAS.mask : 1)
}

/** Seconds to the next cough in gas of strength `g` (> 0). */
export function coughGap(g: number): number {
  const [a, b] = GAS.cough
  return b + (a - b) * Math.min(1, Math.max(0, g))
}

/** Tim: gas rounds (Step 52). Every `every` [min, max] rounds (the first between `first`); only Gasbags (`gasbags` of
 *  the round) and runners come, `size` x a normal round. The gas rolls in with the fog over `roll` s to `level`
 *  strength everywhere and hurts `dps` a second at that strength (slowly); it clears over `clear` s once the round is
 *  won, and a Resupply crate drops. A gas mask costs `maskPrice` at the HQ dugout, or take one off a dead squad man. */
export const GAS_ROUND = {
  first: [6, 8] as [number, number], every: [6, 8] as [number, number],
  size: 0.6, gasbags: 0.35,
  level: 0.45, roll: 8, clear: 6, dps: 1.6,
  maskPrice: 750,
}

/** The round after `last` that will be a gas round, for a 0..1 roll (`last` 0: the first one). */
export function nextGasRound(last: number, roll: number): number {
  const [a, b] = last <= 0 ? GAS_ROUND.first : GAS_ROUND.every
  const k = a + Math.min(b - a, Math.floor(roll * (b - a + 1)))
  return last <= 0 ? k : last + k
}

/** A gas round's zombies: Gasbags and runners only, shuffled. `size`: a normal round's size. */
export function gasMakeup(size: number, rnd: () => number): ('gasbag' | 'runner')[] {
  const n = Math.max(4, Math.round(size * GAS_ROUND.size))
  const bags = Math.max(1, Math.round(n * GAS_ROUND.gasbags))
  const q: ('gasbag' | 'runner')[] = []
  for (let i = 0; i < n; i++) q.push(i < bags ? 'gasbag' : 'runner')
  for (let i = q.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [q[i], q[j]] = [q[j], q[i]] }
  return q
}

/** The round-wide gas strength `t` s into a gas round (rolling in), or `t` s after it was won (`clearing`). */
export function roundGas(t: number, clearing = false): number {
  if (clearing) return GAS_ROUND.level * Math.max(0, 1 - t / GAS_ROUND.clear)
  return GAS_ROUND.level * Math.min(1, Math.max(0, t) / GAS_ROUND.roll)
}
