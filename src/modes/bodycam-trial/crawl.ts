// A zombie with its legs shot out: how it falls, and how it hauls itself along
// after that. Metres, seconds and radians. No three import, so node can test it.
export const CRAWL = {
  legs: 2, // rounds through the legs before they give out. The first only buckles one.
  fall: 0.62, // from the shot to the chest on the tiles
  lie: 0.35, // and how long it lies there
  speed: 0.62,
  turn: 1.1,
  stride: 0.84, // ground covered by one pull of each arm
  reach: 1.12, // stops this far off, with its hands at the player's boots
  ahead: 0.55, // from the hips to the head, and to the heels
  behind: 0.85,
} as const

const clamp = (v: number) => Math.min(1, Math.max(0, v))
const ease = (t: number, a: number, b: number) => {
  const x = clamp((t - a) / (b - a))
  return x * x * (3 - 2 * x)
}

/** The knees go, then the trunk pitches over them, then the arms come out.
 * Each from 0 to 1. `down` is seconds since the legs were shot out. */
export function collapse(down: number) {
  const t = clamp(down / CRAWL.fall)
  // The hips drop at something like gravity, and give a little as they land.
  const drop = clamp((t / 0.82) ** 2) - 0.05 * Math.sin(Math.PI * clamp((t - 0.82) / 0.18))
  return { drop, pitch: ease(t, 0.18, 1), arms: ease(t, 0.12, 0.6), legs: ease(t, 0.45, 1) }
}

/** Speed through one stride, about a mean of 1: a heave from each arm in turn. */
export const heave = (stride: number) => 1 - 0.72 * Math.cos(4 * Math.PI * (stride - 0.05))

const PLANTED = 0.6

/** Where a hand is, ahead of its shoulder and above the floor. `stride` counts
 * strides crawled. While the hand is down it goes back exactly as fast as the
 * body comes forward, so it never slides on the tiles. */
export function crawlHand(stride: number, side: 'l' | 'r') {
  const t = ((stride + (side === 'l' ? 0.5 : 0)) % 1 + 1) % 1
  const front = 0.46, back = front - PLANTED * CRAWL.stride
  if (t < PLANTED) return { ahead: front - t * CRAWL.stride, lift: 0, out: 0.07 }
  const k = (t - PLANTED) / (1 - PLANTED), s = k * k * (3 - 2 * k)
  return { ahead: back + (front - back) * s, lift: 0.15 * Math.sin(Math.PI * k), out: 0.07 + 0.12 * Math.sin(Math.PI * k) }
}

/** Snatching at the player's legs: one arm up, then the other. 0 to 1 each. */
export function snatch(time: number, side: 'l' | 'r') {
  const s = Math.sin(time * 3.4 + (side === 'l' ? Math.PI : 0))
  return s > 0 ? s ** 0.6 : 0
}
