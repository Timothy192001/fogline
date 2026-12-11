// Stamina (plan Step 10): 0-100, drained by sprinting, melee swings, vaulting and climbing; comes back after
// a short rest. Out of breath: no sprinting, slower melee, a shakier aim, hard breathing.
// Plain code (tested in stamina.test.ts).

/** Tuning (Tim: change these). Per second unless it says otherwise. */
export const STAMINA = {
  max: 100,
  /** Sprinting runs out in about 7 s. */
  sprintDrain: 14.5,
  climbDrain: 6,
  /** One-off costs. */
  meleeCost: 12,
  vaultCost: 15,
  /** Seconds of rest before it starts coming back. */
  restDelay: 1.2,
  refill: 24,
  /** Once empty, sprinting stays off until it's back to this. */
  sprintAgain: 30,
  /** Below this share the aim starts to shake and the breathing gets heavy. */
  windedBelow: 0.35,
}

export class Stamina {
  value = STAMINA.max
  /** Ran dry and not yet back to `sprintAgain`. */
  spent = false
  private rest = 0
  /** Long Legs tonic (Step 29) etc.: multipliers. */
  drainMul = 1
  refillMul = 1
  /** Step 69: most stamina x this (Trench Rot lowers it). */
  cap = 1

  get full(): boolean { return this.value >= STAMINA.max }
  get share(): number { return this.value / STAMINA.max }
  get canSprint(): boolean { return !this.spent && this.value > 0 }
  /** 0 when fine, rising to 1 when empty: how out of breath (aim shake, breathing, slower swings). */
  get winded(): number { return this.spent ? 1 : Math.max(0, Math.min(1, (STAMINA.windedBelow - this.share) / STAMINA.windedBelow)) }

  update(dt: number, o: { sprinting: boolean; climbing?: boolean }): void {
    const drain = (o.sprinting ? STAMINA.sprintDrain : 0) + (o.climbing ? STAMINA.climbDrain : 0)
    if (drain > 0) {
      this.use(drain * this.drainMul * dt)
      return
    }
    this.rest += dt
    if (this.rest >= STAMINA.restDelay) this.value = Math.min(STAMINA.max * this.cap, this.value + STAMINA.refill * this.refillMul * dt)
    if (this.value > STAMINA.max * this.cap) this.value = STAMINA.max * this.cap
    if (this.spent && this.value >= STAMINA.sprintAgain) this.spent = false
  }

  /** Pay a one-off cost (a swing, a vault). Always allowed; returns false if you were already empty. */
  spend(n: number): boolean {
    const had = this.value > 0
    this.use(n * this.drainMul)
    return had
  }

  private use(n: number): void {
    this.value = Math.max(0, this.value - n)
    this.rest = 0
    if (this.value <= 0) this.spent = true
  }

  reset(): void { this.value = STAMINA.max; this.spent = false; this.rest = 0 }
}
