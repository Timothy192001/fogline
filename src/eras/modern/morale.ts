// Holdfast's colony morale (genre plan C5): -100..+100, the sum of lasting modifiers (what the colony has) and
// timed ones (what happened lately, expiring after some days). Thresholds make bad times worse and good times
// better. Plain code: no three, no page (plan rule R6).

/** Tim: lasting modifiers (each day they hold), timed ones (value and days), and what the thresholds do. */
export const MORALE = {
  lasting: {
    watchtower: 5, noWatchtower: -7,
    bedsForAll: 5, perMissingBed: -2,
    hotMeals: 5, power: 4, pillarLeader: 5, perHothead: -3, perBarracks: -3,
  },
  timed: {
    death: { value: -15, days: 3 },
    fight: { value: -7, days: 1 },
    swarmHeld: { value: 10, days: 2 },
    rescue: { value: 6, days: 1 },
  },
  /** Below fightBelow: each day fightChance of a fight (two people -7 each, one hurt). */
  fightBelow: -25, fightChance: 0.15, fightInjury: 20,
  /** Below leaveBelow: each day leaveChance that someone leaves with leaveTakes random supplies. */
  leaveBelow: -50, leaveChance: 0.1, leaveTakes: 2,
  /** Above goodAbove: build speed x goodBuild, upkeep x goodUpkeep. Above greatAbove: xp x greatXp. */
  goodAbove: 25, goodBuild: 1.15, goodUpkeep: 0.9,
  greatAbove: 50, greatXp: 1.1,
}

export type TimedId = keyof typeof MORALE.timed

export interface ColonyFacts { watchtower: boolean; beds: number; people: number; hotMeals: boolean; power: boolean; pillarLeader: boolean; hotheads: number; barracks?: number }
export interface Timed { id: TimedId | string; label: string; value: number; daysLeft: number }
export interface Modifier { label: string; value: number; daysLeft: number | null }

/** The lasting modifiers for these facts. */
export function lasting(f: ColonyFacts): Modifier[] {
  const L = MORALE.lasting, out: Modifier[] = []
  out.push(f.watchtower ? { label: 'A watchtower', value: L.watchtower, daysLeft: null } : { label: 'No watchtower', value: L.noWatchtower, daysLeft: null })
  const missing = Math.max(0, f.people - f.beds)
  out.push(missing ? { label: `${missing} short of beds`, value: L.perMissingBed * missing, daysLeft: null } : { label: 'A bed for everyone', value: L.bedsForAll, daysLeft: null })
  if (f.hotMeals) out.push({ label: 'Hot meals', value: L.hotMeals, daysLeft: null })
  if (f.power) out.push({ label: 'Power', value: L.power, daysLeft: null })
  if (f.pillarLeader) out.push({ label: 'A Pillar leads', value: L.pillarLeader, daysLeft: null })
  if (f.barracks) out.push({ label: 'Cramped barracks', value: L.perBarracks * f.barracks, daysLeft: null })
  if (f.hotheads) out.push({ label: `Hothead${f.hotheads > 1 ? 's' : ''}`, value: L.perHothead * f.hotheads, daysLeft: null })
  return out
}

export class Morale {
  timed: Timed[] = []
  /** Something happened: add a timed modifier. */
  add(id: TimedId, label?: string): void {
    const t = MORALE.timed[id]
    this.timed.push({ id, label: label ?? id, value: t.value, daysLeft: t.days })
  }
  /** Every modifier now, lasting first, with its value and days left (the Morale panel). */
  list(f: ColonyFacts): Modifier[] { return [...lasting(f), ...this.timed.map((t) => ({ label: t.label, value: t.value, daysLeft: t.daysLeft }))] }
  value(f: ColonyFacts): number { return Math.max(-100, Math.min(100, this.list(f).reduce((s, m) => s + m.value, 0))) }
  /** A day passes: timed modifiers count down and drop off at 0. */
  dayPassed(): void { for (const t of this.timed) t.daysLeft--; this.timed = this.timed.filter((t) => t.daysLeft > 0) }
}

/** What morale `m` does today. `rnd` rolls the fight and the leaving. */
export function moraleEffects(m: number, rnd: () => number): { fight: boolean; leave: boolean; buildMul: number; upkeepMul: number; xpMul: number } {
  const M = MORALE
  return {
    fight: m < M.fightBelow && rnd() < M.fightChance,
    leave: m < M.leaveBelow && rnd() < M.leaveChance,
    buildMul: m > M.goodAbove ? M.goodBuild : 1,
    upkeepMul: m > M.goodAbove ? M.goodUpkeep : 1,
    xpMul: m > M.greatAbove ? M.greatXp : 1,
  }
}

/** Morale panel rows: "+5 A watchtower", "-15 Ana died (2 days)". */
export function panelRows(mods: Modifier[]): string[] {
  return mods.map((m) => `${m.value > 0 ? '+' : ''}${m.value} ${m.label}${m.daysLeft !== null ? ` (${m.daysLeft} day${m.daysLeft === 1 ? '' : 's'})` : ''}`)
}
