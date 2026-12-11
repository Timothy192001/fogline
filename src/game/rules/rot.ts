// Trench Rot (plan Step 69): a bite starts it. It grows over 2 nights in Last Stand (night time only) or 6 rounds in
// Hold the Line: first a green edge to the view, then coughing, then less stamina, then less health. Serum cures it;
// an Aid Post from level 2 treats an early bite at dawn. If it runs its course you turn.
// Plain code: no three, no page, so it can be tested.
import { difficulty } from './difficulty.ts'

/** Tim: change these. */
export const ROT = {
  /** From the bite to turning: Last Stand nights of play (`nightSec` each), Hold the Line rounds. */
  nights: 2,
  rounds: 6,
  /** When each sign starts (share of the way to turning). */
  tintFrom: 0.1,
  coughFrom: 0.3,
  staminaFrom: 0.45,
  healthFrom: 0.65,
  /** At the very end: most stamina and most health x these (falling in a straight line from where they start). */
  staminaMin: 0.5,
  healthMin: 0.5,
  /** A cough every [slow, fast] s from `coughFrom` to the end. */
  cough: [18, 6] as [number, number],
  /** The Aid Post (level 2+) treats a bite at dawn if it's less than this far along, for this much medicine. */
  aidBefore: 0.5,
  aidMedicine: 2,
  /** Last Stand: chance a Howler or Gasbag you kill leaves a tissue sample (the Aid Post makes serum from it). */
  sample: 0.6,
  /** Hold the Line: a serum at the HQ dugout (Pay). */
  holdPrice: 1500,
}

export interface RotSigns {
  /** 0..1 strength of the green edge. */
  tint: number
  /** Seconds between coughs (0: none). */
  cough: number
  /** Most stamina and most health x these. */
  stamina: number
  health: number
}

/** Up to 1, and exactly 1 when within a hair of it (sums of small steps fall just short). */
const snap = (p: number) => (p > 1 - 1e-9 ? 1 : p)
const ramp = (p: number, from: number) => Math.max(0, Math.min(1, (p - from) / (1 - from)))

export class Rot {
  /** How far along (0 = just bitten, 1 = turning); -1: not infected. */
  p = -1
  get on(): boolean { return this.p >= 0 }
  get turned(): boolean { return this.p >= 1 }
  /** A bite: starts it (a second bite doesn't restart it). */
  bite(): boolean { if (this.on) return false; this.p = 0; return true }
  cure(): boolean { const was = this.on; this.p = -1; return was }
  /** Last Stand: `dt` seconds of night pass (`nightSec`: a night's length). */
  night(dt: number, nightSec: number): void { if (this.on) this.p = snap(this.p + dt * difficulty().rot / (ROT.nights * nightSec)) }
  /** Hold the Line: a round goes by. */
  round(): void { if (this.on) this.p = snap(this.p + difficulty().rot / ROT.rounds) }
  signs(): RotSigns {
    if (!this.on) return { tint: 0, cough: 0, stamina: 1, health: 1 }
    const p = this.p
    return {
      tint: this.p >= ROT.tintFrom ? 0.25 + 0.75 * ramp(p, ROT.tintFrom) : 0,
      cough: p >= ROT.coughFrom ? ROT.cough[0] + (ROT.cough[1] - ROT.cough[0]) * ramp(p, ROT.coughFrom) : 0,
      stamina: 1 - (1 - ROT.staminaMin) * ramp(p, ROT.staminaFrom),
      health: 1 - (1 - ROT.healthMin) * ramp(p, ROT.healthFrom),
    }
  }
  /** The Aid Post at dawn: does it treat this bite? (level, medicine in stock) */
  aidTreats(level: number, bitesFrom: number, medicine: number): boolean {
    return this.on && level >= bitesFrom && this.p < ROT.aidBefore && medicine >= ROT.aidMedicine
  }
  toJSON(): number { return this.p }
  load(raw: unknown): void { this.p = typeof raw === 'number' && isFinite(raw) && raw >= 0 ? Math.min(1, raw) : -1 }
}
