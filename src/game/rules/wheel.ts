// The weapon wheel (plan Step 45): plain rules, tested. Tap swap to change to the next gun as before; hold it and a
// small wheel of what you carry opens: push the view (mouse, right stick, or drag the phone's ⇄ button) toward a gun
// and let go to take it.

/** Tim: how long a hold opens the wheel (s), and how far you must push before a gun is picked (look radians / pixels). */
export const WHEEL = { hold: 0.3, deadLook: 0.05, deadDrag: 18, maxLook: 0.2 }

/** Which of `n` items the push (dx right, dy down) points at: item 0 at the top, then clockwise; -1 inside `dead`. */
export function wheelPick(n: number, dx: number, dy: number, dead: number): number {
  if (n <= 0 || Math.hypot(dx, dy) < dead) return -1
  const a = Math.atan2(dx, -dy) // 0 up, clockwise positive
  const step = (Math.PI * 2) / n
  return ((Math.round(a / step) % n) + n) % n
}

/** Where item i of n sits on the wheel (unit circle, x right, y down). */
export function wheelSpot(i: number, n: number): [number, number] {
  const a = (i / n) * Math.PI * 2
  return [Math.sin(a), -Math.cos(a)]
}

/** The swap button over time: a quick press is a tap (next gun); held past WHEEL.hold it opens the wheel. */
export class SwapHold {
  t = -1
  open = false
  /** Feed the button each frame. Returns 'tap' on a quick release, 'pick' when an open wheel is let go, else null. */
  update(dt: number, down: boolean): 'tap' | 'pick' | null {
    if (down) {
      if (this.t < 0) this.t = 0
      else this.t += dt
      if (this.t >= WHEEL.hold) this.open = true
      return null
    }
    if (this.t < 0) return null
    const was = this.open
    this.t = -1
    this.open = false
    return was ? 'pick' : 'tap'
  }
}
