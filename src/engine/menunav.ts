// Menus (plan Step 91.3): the plain rules behind "Back always goes back one screen". No DOM here (tested in
// menunav.test.ts); menunavui.ts reads the page, the keyboard, touches and the controller and applies them.
//
// How back works: every open menu is an `.overlay`. The one on top (highest z-index, then latest in the page) is
// the current screen, and its back control is the first visible element matching BACK_TARGETS, in that order.
// Going back = clicking it, so each screen's own button code does the work (and a mouse, a tap, Esc, a swipe and
// controller B all do exactly the same thing).

/** Tuning: the back swipe and the controller. */
export const BACK = {
  /** A back swipe must start this close to the left edge (px; plus the safe area). */
  edge: 28,
  /** ...travel at least this far right (px) */
  minDx: 70,
  /** ...no more than this much up or down per px right */
  maxSlope: 0.6,
  /** ...within this long (ms). */
  maxMs: 650,
  /** Controller buttons (W3C standard mapping): B goes back, A presses the control in focus. */
  padBack: 1,
  padPress: 0,
}

/** What "back" presses on a screen, in order of preference. */
export const BACK_TARGETS: readonly string[] = [
  '[data-back]', // a screen's own back / close / resume button (marked in menu.ts, invscreen, fieldmap, dayscreen)
  '.back', // older pages' Back
  '[data-close]',
  '.panel.over button.again', // the end card: back to the title
]

export interface Touch0 { x: number; y: number; t: number }

/** Is a finished touch a back swipe (from the left edge, rightwards, mostly flat, quick)? `inset`: safe area left. */
export function isBackSwipe(start: Touch0, end: Touch0, inset = 0): boolean {
  if (start.x > BACK.edge + inset) return false
  const dx = end.x - start.x, dy = Math.abs(end.y - start.y)
  return dx >= BACK.minDx && dy <= dx * BACK.maxSlope && end.t - start.t <= BACK.maxMs
}

/** The top screen among the open ones: highest z-index, then the last in page order. -1 when none. */
export function topIndex(layers: readonly { z: number; order: number }[]): number {
  let best = -1
  for (let i = 0; i < layers.length; i++) {
    const a = layers[i], b = layers[best]
    if (best < 0 || a.z > b.z || (a.z === b.z && a.order > b.order)) best = i
  }
  return best
}

/** The back control to press: the first target (BACK_TARGETS order) that has a visible match. -1 when none. */
export function pickBack(visible: readonly boolean[][]): [number, number] {
  for (let t = 0; t < visible.length; t++) {
    const i = visible[t].indexOf(true)
    if (i >= 0) return [t, i]
  }
  return [-1, -1]
}

/** A pad button went down this frame. */
export function padEdge(down: readonly boolean[], prev: readonly boolean[], i: number): boolean {
  return !!down[i] && !prev[i]
}
