// The Aid Post (plan Step 65): wounded squad men carry their wounds from one night to the next; each day some of it
// heals, much more with an Aid Post (if there's medicine for it). From level 2 it treats bites before they turn
// (Steps 68 and 78 use that) and makes serum (crafting.ts); splints from level 1.
// Plain code: no three, no page, so it can be tested.

/** Tim: change these. */
export const AID = {
  /** Share of a man's missing health that comes back each day: [no Aid Post, level 1, level 2, level 3]. */
  heal: [0.3, 0.6, 0.8, 1],
  /** A man under this share of his health counts as wounded (listed on the Squad tab, uses medicine at dawn). */
  woundedBelow: 0.95,
  /** From this level the Aid Post treats bites before they turn. */
  bitesFrom: 2,
}

/** A man's health after a day (hp of max). `level`: the Aid Post's (0 = none); `medicine`: false if it ran out
 *  (then the Aid Post can't do its work and he heals as if there were none). The dead stay dead (hp <= 0). */
export function healDay(hp: number, max: number, level: number, medicine: boolean): number {
  if (hp <= 0) return hp
  const k = AID.heal[medicine ? Math.max(0, Math.min(AID.heal.length - 1, Math.floor(level))) : 0]
  return Math.min(max, Math.round(hp + (max - hp) * k))
}

export function isWounded(hp: number, max: number): boolean { return hp > 0 && hp < max * AID.woundedBelow }

export function treatsBites(level: number): boolean { return level >= AID.bitesFrom }

/** From a save: each man's health share (0..1), 1 for anything missing or bad. */
export function loadHealth(raw: unknown, men: number): number[] {
  const out = new Array(men).fill(1)
  if (Array.isArray(raw)) raw.slice(0, men).forEach((v, i) => { if (typeof v === 'number' && isFinite(v)) out[i] = Math.min(1, Math.max(0.05, v)) })
  return out
}
