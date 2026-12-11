// Squad orders (Step 76, Last Stand): hold the use button with nothing to use and a small wheel of orders opens; push
// the view (or drag the button) to one and let go. The order goes to the nearest free man (Back to the line: every man
// on an order; Cease fire: the whole section). Plain code: no three, no page.

export type OrderId = 'hold' | 'follow' | 'guard' | 'gun' | 'cease' | 'back'
export const ORDER_IDS: OrderId[] = ['hold', 'follow', 'guard', 'gun', 'cease', 'back']

/** Tim: change these. */
export const ORDERS = {
  /** How long the use button must be held (s) to open the wheel. */
  hold: 0.45,
  /** Only a man this near you (m) takes an order. */
  reach: 16,
  /** Hold here: the spot this far ahead of you (m). */
  ahead: 5,
  /** Follow me: he keeps this far behind you and this far to the side (m); further than `catchUp` he runs faster. */
  gap: 2.2,
  side: 0.9,
  catchUp: 8,
  /** A man manning a machine gun fires this much faster. */
  gunRate: 4,
  label: { hold: 'Hold here', follow: 'Follow me', guard: 'Guard', gun: 'Man the gun', cease: 'Cease fire', back: 'Back to line' } as Record<OrderId, string>,
}

export interface Spot { x: number; z: number }

/** The nearest of `list` (with `ok` false skipped) within `max` m of (x, z); -1 if none. */
export function nearest(list: (Spot & { ok?: boolean })[], x: number, z: number, max = Infinity): number {
  let best = -1, bd = max
  list.forEach((s, i) => { if (s.ok === false) return; const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; best = i } })
  return best
}

/** The spot `dist` m ahead of someone at (x, z) facing `yaw` (0: looking along -z). */
export function ahead(x: number, z: number, yaw: number, dist: number): Spot {
  return { x: x - Math.sin(yaw) * dist, z: z - Math.cos(yaw) * dist }
}

/** Where a follower stands: behind and a little to the right of the leader. */
export function followSpot(x: number, z: number, yaw: number): Spot {
  const bx = Math.sin(yaw) * ORDERS.gap, bz = Math.cos(yaw) * ORDERS.gap // behind
  const rx = Math.cos(yaw) * ORDERS.side, rz = -Math.sin(yaw) * ORDERS.side // right
  return { x: x + bx + rx, z: z + bz + rz }
}

/** A follower's pace: x1 near, up to x1.6 when he's fallen far behind. */
export function followPace(d: number): number { return 1 + Math.min(0.6, Math.max(0, (d - ORDERS.catchUp) / 20)) }

/** The wheel's labels (Cease fire reads Fire at will while the section is holding its fire). */
export function orderLabels(ceased: boolean): string[] {
  return ORDER_IDS.map((o) => (o === 'cease' && ceased ? 'Fire at will' : ORDERS.label[o]))
}
