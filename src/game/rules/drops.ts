// Drops (power-ups, plan Step 31): plain rules, tested. Now and then a zombie you kill leaves a glowing item
// behind. Walk into it to take it. It hovers, flashes when it's about to go, and is gone after half a minute.
// A few last a while (timers on the HUD); the rest happen at once.

export type DropKind = 'resupply' | 'double' | 'sharp' | 'barrage' | 'sapper' | 'rapid'

export interface DropDef { name: string; w: number; secs: number; line: string; short: string; color: string }

/** Tim: odds, limits and what each drop is. */
export const DROPS = {
  /** Chance a kill by the player drops something; at most this many a round, never closer together than `gap` s. */
  chance: 0.04, perRound: 4, gap: 12,
  /** Seconds it lies there; it starts flashing at `flash`. How close (m) you walk to take it. */
  life: 30, flash: 20, reach: 1.3,
  /** Pay for the two that come with it. */
  barragePay: 400, sapperPay: 200,
  kinds: {
    resupply: { name: 'Resupply', w: 22, secs: 0, line: 'Ammunition coming up the line: every gun full!', short: 'R', color: '#d8c070' },
    double: { name: 'Double Pay', w: 18, secs: 30, line: 'Paymaster says double pay, thirty seconds!', short: '2×', color: '#e8d27a' },
    sharp: { name: 'Sharp Steel', w: 14, secs: 30, line: 'Fix bayonets: every hit kills, thirty seconds!', short: 'SS', color: '#c84a3a' },
    barrage: { name: 'Barrage', w: 10, secs: 0, line: 'Guns are firing on the wire: heads down!', short: 'B', color: '#e08a3a' },
    sapper: { name: "Sapper's Work", w: 16, secs: 0, line: 'Sappers have the barricades back up!', short: 'SW', color: '#8aa86a' },
    rapid: { name: 'Rapid Fire', w: 20, secs: 30, line: 'Mad minute! Work those bolts, thirty seconds!', short: 'RF', color: '#6aa0d8' },
  } as Record<DropKind, DropDef>,
  /** Who says it (text on the HUD; the field telephone). */
  caller: 'Officer (telephone)',
}

export const DROP_KINDS = Object.keys(DROPS.kinds) as DropKind[]

/** Which drop a 0..1 roll picks, by weight. */
export function pickDrop(roll: number): DropKind {
  const total = DROP_KINDS.reduce((n, k) => n + DROPS.kinds[k].w, 0)
  let r = Math.min(0.999999, Math.max(0, roll)) * total
  for (const k of DROP_KINDS) { if (r < DROPS.kinds[k].w) return k; r -= DROPS.kinds[k].w }
  return DROP_KINDS[DROP_KINDS.length - 1]
}

/** When drops fall. `bias`: the chance is multiplied by it (the ruined farm: 2). */
export class DropRules {
  dropped = 0
  last = -1e9

  /** A kill at time `now`: what drops, or null. `roll` decides whether, `kindRoll` what. */
  onKill(now: number, roll: number, kindRoll: number, bias = 1): DropKind | null {
    if (this.dropped >= DROPS.perRound || now - this.last < DROPS.gap) return null
    if (roll >= DROPS.chance * bias) return null
    this.dropped++
    this.last = now
    return pickDrop(kindRoll)
  }

  newRound(): void { this.dropped = 0 }
}

/** The timed ones running now (seconds left each). */
export class Buffs {
  left: Partial<Record<DropKind, number>> = {}

  start(k: DropKind): void { if (DROPS.kinds[k].secs > 0) this.left[k] = DROPS.kinds[k].secs }
  on(k: DropKind): boolean { return (this.left[k] ?? 0) > 0 }
  update(dt: number): DropKind[] {
    const ended: DropKind[] = []
    for (const k of Object.keys(this.left) as DropKind[]) {
      const t = this.left[k]! - dt
      if (t <= 0) { delete this.left[k]; ended.push(k) } else this.left[k] = t
    }
    return ended
  }
  /** For the HUD: [kind, share of its time left]. */
  list(): [DropKind, number][] { return (Object.keys(this.left) as DropKind[]).map((k) => [k, this.left[k]! / DROPS.kinds[k].secs]) }
  clear(): void { this.left = {} }
}

/** A drop lying in the field: visible? (it blinks in its last seconds) and gone? */
export function dropShow(age: number): { visible: boolean; gone: boolean } {
  if (age >= DROPS.life) return { visible: false, gone: true }
  if (age < DROPS.flash) return { visible: true, gone: false }
  const rate = age > DROPS.life - 4 ? 8 : 4 // blinks faster near the end
  return { visible: Math.floor(age * rate) % 2 === 0, gone: false }
}
