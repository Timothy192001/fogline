// Hunger, thirst and tiredness (plan Step 70, Last Stand only): 0 (fine) to 100, rising slowly over a night.
// Rations, a water can and a night's sleep in a bed bring them down. High ones lower your stamina and steady aim;
// only near 100 do they cost health, and from a fresh start that never happens inside 10 minutes of play.
// Plain code: no three, no page, so it can be tested.

export type Need = 'hunger' | 'thirst' | 'tired'
export const NEED_IDS: Need[] = ['hunger', 'thirst', 'tired']

/** Tim: change these. */
export const NEEDS = {
  names: { hunger: 'Hungry', thirst: 'Thirsty', tired: 'Tired' } as Record<Need, string>,
  /** How much each rises a minute of night (a night is 12 minutes). */
  rise: { hunger: 4.5, thirst: 6, tired: 3.5 } as Record<Need, number>,
  /** Where each starts a night after a good day (fed from the section's food, water, a bed). */
  rested: { hunger: 10, thirst: 10, tired: 5 } as Record<Need, number>,
  /** The day without: food ran short (hunger), no bed for you (tiredness) — these are what you start the night at. */
  unfed: 45,
  noBed: 40,
  /** What using an item takes off. */
  eat: { ration: { hunger: 40 }, water: { thirst: 50 }, rum: { tired: 10, thirst: -5 } } as Record<string, Partial<Record<Need, number>>>,
  /** Effects start at `from`, and are full at 100: stamina x (1 - stamina), an aim drift up to `shake` (added to the look
   *  each frame, like the gas's `GAS.sway`). */
  from: 60,
  stamina: 0.3,
  shake: 0.0012,
  /** Above `drainFrom`, health drains this much a second for each need that high. */
  drainFrom: 95,
  drain: 0.25,
}

export type NeedLevels = Record<Need, number>

export function fresh(): NeedLevels { return { ...NEEDS.rested } }

const clamp = (x: number) => Math.max(0, Math.min(100, x))

/** `dt` seconds of night pass. */
export function rise(n: NeedLevels, dt: number): NeedLevels {
  const o = { ...n }
  for (const k of NEED_IDS) o[k] = clamp(o[k] + (NEEDS.rise[k] * dt) / 60)
  return o
}

/** Eat or drink item `id`: the new levels, or null if it does nothing for needs. */
export function consume(n: NeedLevels, id: string): NeedLevels | null {
  const e = NEEDS.eat[id]
  if (!e) return null
  const o = { ...n }
  for (const k of NEED_IDS) o[k] = clamp(o[k] - (e[k] ?? 0))
  return o
}

/** The day between nights: fed if the section had food; `noBed`: share of the men without a bed (0..1: short of beds,
 *  everyone sleeps in turns, you too). */
export function restDay(fed: boolean, noBed: number): NeedLevels {
  const k = Math.max(0, Math.min(1, noBed))
  return { hunger: fed ? NEEDS.rested.hunger : NEEDS.unfed, thirst: NEEDS.rested.thirst, tired: NEEDS.rested.tired + (NEEDS.noBed - NEEDS.rested.tired) * k }
}

/** What the levels do: stamina x, aim shake, health lost a second. */
export function needEffects(n: NeedLevels): { stamina: number; shake: number; drain: number } {
  let worst = 0, drain = 0
  for (const k of NEED_IDS) {
    worst = Math.max(worst, Math.max(0, (n[k] - NEEDS.from) / (100 - NEEDS.from)))
    if (n[k] > NEEDS.drainFrom) drain += NEEDS.drain
  }
  return { stamina: 1 - NEEDS.stamina * worst, shake: NEEDS.shake * worst, drain }
}

/** The word for a level, or '' when it doesn't matter yet. */
export function needWord(k: Need, v: number): string {
  if (v < 40) return ''
  const w = v >= 85 ? 'Very ' : v >= NEEDS.from ? '' : 'A little '
  return (w + NEEDS.names[k].toLowerCase()).replace(/^./, (c) => c.toUpperCase())
}

export function loadNeeds(raw: unknown): NeedLevels {
  const o = fresh()
  if (raw && typeof raw === 'object') for (const k of NEED_IDS) { const v = (raw as Record<string, unknown>)[k]; if (typeof v === 'number' && isFinite(v)) o[k] = clamp(v) }
  return o
}
