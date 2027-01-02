interface Loop {
  time: number
  enabled: boolean
  setEffectiveWeight(weight: number): void
}

interface Player {
  action(name: string): Loop | null
  play(name: string, fade: number, speed: number): void
}

/** A hit or grab can interrupt a walk-to-sprint fade. Body.play starts
 * each outgoing fade at full strength, so a barely visible stride would
 * suddenly jerk the legs forward. Fade from the whole current mix instead. */
export class ZombieBlend {
  private weights = new Map<Loop, number>()
  private target?: Loop
  private remaining = 0

  play(body: Player, name: string, fade: number, speed: number, dt: number) {
    const next = body.action(name)
    if (!next) return
    // Let Body choose stride phase and playback speed. When reversing a
    // fade, keep the phase of the loop that's still on screen.
    const resume = next !== this.target && this.weights.has(next) ? next.time : undefined
    body.play(name, fade, speed)
    if (resume !== undefined) next.time = resume
    if (next !== this.target) {
      this.remaining = this.target ? fade : 0
      this.target = next
      if (!this.weights.has(next)) this.weights.set(next, 0)
    } else if (!this.remaining) return

    const step = dt >= this.remaining ? 1 : dt / this.remaining
    this.remaining = Math.max(0, this.remaining - dt)
    for (const [action, weight] of this.weights) {
      const goal = action === next ? 1 : 0
      const value = weight + (goal - weight) * step
      // setEffectiveWeight also cancels the mixer's two-clip fade.
      action.setEffectiveWeight(value)
      if (value === 0 && action !== next) {
        action.enabled = false
        this.weights.delete(action)
      } else this.weights.set(action, value)
    }
  }
}
