// Genre plan Step A4: the shared world clock for Endure and Holdfast. A game day is 24 real minutes (15 day, 9 night).
// `t` is real seconds of game time since 00:00 on day 1. Last Stand keeps its own night clock (rules/night.ts).
// Plain code: no three, no page (plan rule R6).

/** Tim: real seconds per game hour, when day and night start (game hours), and how long dusk and dawn take (real s). */
export const CLOCK = { realSecPerGameHour: 60, dayStart: 6, nightStart: 21, rampSec: 45 }

const DAY_SEC = () => 24 * CLOCK.realSecPerGameHour

/** Game hour 0..24 (fractional). */
export function hourOf(t: number): number {
  const h = (t / CLOCK.realSecPerGameHour) % 24
  return h < 0 ? h + 24 : h
}
/** 'HH:MM' for the HUD. */
export function clockText(t: number): string {
  const m = Math.floor(hourOf(t) * 60 + 1e-6)
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}
/** Night: from nightStart to dayStart. */
export function isNight(t: number): boolean {
  const h = hourOf(t)
  return h >= CLOCK.nightStart || h < CLOCK.dayStart
}
/** Day number, 1-based; a new day starts at midnight. */
export function dayOf(t: number): number { return Math.floor(t / DAY_SEC()) + 1 }

/** 0 dark .. 1 full day. Dusk fades over rampSec ending at nightStart; dawn brightens over rampSec from dayStart. */
export function lightLevel(t: number): number {
  const s = hourOf(t) * CLOCK.realSecPerGameHour // real seconds since midnight
  const dawn = CLOCK.dayStart * CLOCK.realSecPerGameHour
  const dusk = CLOCK.nightStart * CLOCK.realSecPerGameHour
  if (s < dawn || s >= dusk) return 0
  if (s < dawn + CLOCK.rampSec) return (s - dawn) / CLOCK.rampSec
  if (s > dusk - CLOCK.rampSec) return (dusk - s) / CLOCK.rampSec
  return 1
}
/** The time sleep wakes you: the next dayStart strictly after t. */
export function skipToDawn(t: number): number {
  const dawnInDay = CLOCK.dayStart * CLOCK.realSecPerGameHour
  const dayStartT = Math.floor(t / DAY_SEC()) * DAY_SEC()
  const today = dayStartT + dawnInDay
  return today > t ? today : today + DAY_SEC()
}
/** Game hours (fractional) from t until the clock next reads `hour`. */
export function hoursUntil(t: number, hour: number): number {
  const d = (hour - hourOf(t) + 24) % 24
  return d === 0 ? 24 : d
}
/** t for day `day` (1-based) at game hour `hour`. */
export function timeAt(day: number, hour: number): number { return (day - 1) * DAY_SEC() + hour * CLOCK.realSecPerGameHour }
