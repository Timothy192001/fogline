// The scoped rifle's sight (plan Step 39): plain rules, tested. Looking through the scope the view sways with
// your breathing; for a short while after you settle in it holds steady (that costs stamina), then the sway
// comes back, worse when you're out of breath. The steadiness comes back while you're not looking through it.

/** Tim: the scope's zoom, the sway and the steady spell. */
export const SCOPE = {
  /** Field of view through the scope (degrees). */
  fov: 15,
  /** Breathing sway (radians at full sway) and how fast it goes round (per second). */
  sway: 0.0045, rate: 0.55,
  /** Out of breath: the sway grows by up to this much. */
  windedMul: 2.2,
  /** Seconds of steady aim when you settle in, the sway left while steady, and what it costs (stamina per second). */
  steadyFor: 2.5, steadySway: 0.15, steadyCost: 9,
  /** Steadiness comes back this fast (seconds per second) while you're not on the scope. */
  steadyBack: 0.8,
  /** How far into the aim (0..1) the scope view takes over from the gun. */
  showAt: 0.85,
}

/** The sway offset [yaw, pitch] (radians) at time `t` with sway share `k` (0..1+). A slow figure-of-eight. */
export function scopeSway(t: number, k: number): [number, number] {
  const a = SCOPE.sway * k, w = Math.PI * 2 * SCOPE.rate
  return [Math.sin(t * w) * a, Math.sin(t * w * 2 + 0.7) * a * 0.6 + Math.sin(t * w * 0.37) * a * 0.3]
}

/** The steady spell: how much is left, and the sway share it gives. */
export class ScopeSteady {
  left = SCOPE.steadyFor
  /** One frame: `scoped` looking through it; `stamina` above zero to steady; `winded` 0..1. Returns the sway share and the stamina used. */
  update(dt: number, scoped: boolean, staminaLeft: number, winded: number): { k: number; cost: number } {
    if (!scoped) { this.left = Math.min(SCOPE.steadyFor, this.left + dt * SCOPE.steadyBack); return { k: 0, cost: 0 } }
    const out = 1 + (SCOPE.windedMul - 1) * winded
    if (this.left > 0 && staminaLeft > 0) {
      this.left = Math.max(0, this.left - dt)
      return { k: SCOPE.steadySway * out, cost: SCOPE.steadyCost * dt }
    }
    return { k: out, cost: 0 }
  }
}
