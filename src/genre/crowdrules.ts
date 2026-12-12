// Genre plan Step A5: who in a big crowd is a full zombie (near) and who is a cheap far member (impostor card).
// Far members are cheap: position, heading, speed, target. They become full zombies when they cross the near
// radius AND a slot is free (phone caps, plan rule R5); otherwise they wait in a ring at the edge. A 2 m band
// stops members flicking between the two. Plain code: no three, no page (plan rule R6). O(n) per update plus a
// sort of only the members asking for a slot.

export type CrowdTier = 'low' | 'medium' | 'high'

/** Tim: near radius (m) by quality, the swap band, the fade, and how many full zombies may be within it. */
export const CROWD = {
  nearM: { low: 18, medium: 25, high: 25 } as Record<CrowdTier, number>,
  hysteresisM: 2,
  fadeSec: 0.25,
  maxNear: { low: 14, medium: 24, high: 24 } as Record<CrowdTier, number>,
  /** Waiting members stand this far outside the near radius. */
  ringM: 0.6,
  /** Far members update their movement at most this often (s); near ones every frame (the Horde). */
  farStepSec: 0.2,
  /** Body variants x scale range x walk phases (no two look cloned). */
  variants: 8, scale: [0.9, 1.1] as [number, number], phases: 4,
}

export interface Member {
  x: number; z: number; heading: number; speed: number
  tx: number; tz: number
  near: boolean
  waiting: boolean
  /** 0..1: how much of the far card shows (fades over CROWD.fadeSec). */
  card: number
  variant: number; scale: number; phase: number
}

/** A new far member; `rnd` gives 0..1. */
export function makeMember(x: number, z: number, tx: number, tz: number, speed: number, rnd: () => number): Member {
  const [a, b] = CROWD.scale
  return {
    x, z, tx, tz, speed, heading: Math.atan2(tx - x, tz - z), near: false, waiting: false, card: 1,
    variant: Math.floor(rnd() * CROWD.variants) % CROWD.variants, scale: a + (b - a) * rnd(), phase: rnd(),
  }
}

/** Move far members toward their target (the near ones are moved by the Horde). Waiting ones hold the ring. */
export function stepFar(ms: Member[], dt: number, px: number, pz: number, tier: CrowdTier): void {
  const ring = CROWD.nearM[tier] + CROWD.ringM
  for (const m of ms) {
    if (m.near) continue
    const dx = m.tx - m.x, dz = m.tz - m.z
    const d = Math.hypot(dx, dz)
    if (d > 1e-6) {
      const s = Math.min(d, m.speed * dt)
      m.x += dx / d * s; m.z += dz / d * s
      m.heading = Math.atan2(dx, dz)
    }
    if (m.waiting) {
      // hold at the edge, sliding round it rather than stepping inside
      const rx = m.x - px, rz = m.z - pz
      const r = Math.hypot(rx, rz) || 1
      if (r < ring) { m.x = px + rx / r * ring; m.z = pz + rz / r * ring }
    }
  }
}

/** Decide near/far for everyone around (px, pz). Returns how many are near. */
export function assign(ms: Member[], px: number, pz: number, tier: CrowdTier): number {
  const R = CROWD.nearM[tier], out = R + CROWD.hysteresisM, cap = CROWD.maxNear[tier]
  let near = 0
  const want: { m: Member; d: number }[] = []
  for (const m of ms) {
    const d = Math.hypot(m.x - px, m.z - pz)
    if (m.near && d > out) m.near = false
    if (m.near) { near++; continue }
    if (d < R) want.push({ m, d }); else m.waiting = false
  }
  want.sort((a, b) => a.d - b.d)
  for (const w of want) {
    if (near < cap) { w.m.near = true; w.m.waiting = false; near++ } else w.m.waiting = true
  }
  return near
}

/** Fade the far cards: out while near, in while far. */
export function fadeCards(ms: Member[], dt: number): void {
  const k = dt / CROWD.fadeSec
  for (const m of ms) m.card = m.near ? Math.max(0, m.card - k) : Math.min(1, m.card + k)
}

/** The walk phase (0..CROWD.phases-1) a far card shows at time t. */
export function phaseAt(m: Member, t: number, stepRate = 1.7): number {
  return Math.floor(((t * stepRate * m.speed / 1.0 + m.phase) % 1 + 1) % 1 * CROWD.phases) % CROWD.phases
}
