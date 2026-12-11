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
