// Genre plan Step B1: how intense things are for the player right now, 0..100 (the AI Director's input, after the
// published Left 4 Dead talk: survivor intensity rises with damage taken, going down, being grabbed and kills close
// by, and decays only once nothing is engaging you). Plain code: no three, no page (plan rule R6).

/** Tim: what raises intensity and how fast it decays. */
export const INTENSITY = {
  max: 100,
  /** Per percent of max health lost. */
  hurtPerHpPct: 1.2,
  downed: 35,
  grabbed: 20,
  /** A kill at distance d < killNearRadius adds killNearMax x (1 - d / killNearRadius). */
  killNearMax: 8, killNearRadius: 8,
  /** Points lost per second once disengaged for holdWhileEngagedSec. */
  decayPerSec: 6,
  holdWhileEngagedSec: 3,
  /** A chasing zombie this close (m) counts as engaging you. */
  engageM: 6,
}

export class Intensity {
  value = 0
  /** Seconds since something last engaged you. */
  private calm = 0

  private add(n: number): void { this.value = Math.min(INTENSITY.max, Math.max(0, this.value + n)) }
  /** You lost `pct` percent of your max health. */
  hurt(pct: number): void { if (pct > 0) this.add(INTENSITY.hurtPerHpPct * pct) }
  downed(): void { this.add(INTENSITY.downed) }
  grabbed(): void { this.add(INTENSITY.grabbed) }
  /** A zombie died `d` metres from you. */
  killNear(d: number): void { if (d < INTENSITY.killNearRadius) this.add(INTENSITY.killNearMax * (1 - Math.max(0, d) / INTENSITY.killNearRadius)) }
  /** Advance time. `engaged`: a zombie that is chasing you is within INTENSITY.engageM. */
  update(dt: number, engaged: boolean): void {
    if (engaged) { this.calm = 0; return }
    this.calm += dt
    const over = this.calm - INTENSITY.holdWhileEngagedSec
    if (over > 0) this.add(-INTENSITY.decayPerSec * Math.min(dt, over))
  }
}

/** Is anything engaging you? `chasers`: distances (m) of zombies that are chasing you. */
export function engaged(chasers: Iterable<number>): boolean {
  for (const d of chasers) if (d <= INTENSITY.engageM) return true
  return false
}
