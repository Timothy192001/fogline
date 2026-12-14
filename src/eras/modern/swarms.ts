// Genre C12 (pure): the Holdfast's swarm calendar. Swarms on fixed days (with jitter), warned ahead, from one side
// (the final one from every side), growing each time. Prowlers: small unannounced runner groups at night from day 8.
// Times are game hours since the start of day 1 (00:00), the same hours as src/genre/clock.ts.

/** Tim: the swarm calendar. schedule = days a swarm comes; size = base + perSwarm x index (index 0 for the first). */
export const SWARMS = {
  days: 30,
  schedule: [4, 7, 10, 13, 16, 19, 22, 25, 28],
  finalDay: 30,
  warnGameHours: 8,
  finalWarnGameHours: 24,
  jitterGameHours: 6,
  /** Swarms arrive at night: this hour of their day, plus or minus the jitter. */
  arriveHour: 23,
  size: { base: 10, perSwarm: 8 }, // G4 balance (was 20 + 14 a swarm, final x3): see reference/genre/balance.md; growth 4 -> 8 a swarm (they grow: 10 to 74, 131 on the last)
  finalMul: 1.6,
  prowlersFromDay: 8,
  prowlerSize: [3, 5] as [number, number],
  prowlerChancePerNight: 0.35,
}

/** Tim: Holdfast difficulties (C17). swarmMul scales swarm and prowler sizes; prowlersFromDay overrides; radioWarnsProwlers false = no warnings for them. */
export const HOLDFAST_DIFFICULTY = {
  quiet: { name: 'Quiet', swarmMul: 0.6, upkeepMul: 0.8, prowlersFromDay: SWARMS.prowlersFromDay, radioWarnsProwlers: true },
  hard: { name: 'Hard', swarmMul: 1, upkeepMul: 1, prowlersFromDay: SWARMS.prowlersFromDay, radioWarnsProwlers: true },
  dire: { name: 'Dire', swarmMul: 1.3, upkeepMul: 1, prowlersFromDay: 5, radioWarnsProwlers: false },
  horde: { name: 'Horde', swarmMul: 1, upkeepMul: 0.7, prowlersFromDay: 3, radioWarnsProwlers: true },
}

/** Tim: the Horde difficulty. A swarm EVERY night from the first, sized size.base + size.perDaySq x day²: about 85 on
 *  night 2, 760 on day 10, 2,800 on day 20, and 6,350 on day 30 (x finalMul on the last). From `allSidesFrom` they come
 *  from every side at once. They step out of the dark `releasePerSec` a second, and this many walk at once (the rest
 *  wait in the dark behind them; the nearest are full bodies, the rest crowd cards). */
export const HORDE = {
  size: { base: 50, perDaySq: 7 },
  finalMul: 1.5,
  allSidesFrom: 3,
  releasePerSec: 30,
  maxAlive: { desktop: 450, phone: 170 },
}
/** A Horde night's swarm size. */
export const hordeSize = (day: number): number => Math.round(HORDE.size.base + HORDE.size.perDaySq * day * day)
export type Difficulty = keyof typeof HOLDFAST_DIFFICULTY

/** Tim: starting a campaign on a later day (the Holdfast card's "Start on day"). From the start day on, a swarm comes
 *  EVERY night, sized size.base + size.perDaySq x day² (Hard; x the difficulty's swarmMul): about 225 on day 14,
 *  450 on day 20, and the last on day 30 x SWARMS.finalMul. They step out faster (releasePerSize) and more walk at once
 *  on a computer (maxAliveDesktop; phones keep SWARM_RUN.maxAlive). startHour: the game hour you arrive on the start
 *  day (night falls at 21:00), arriveHour: when that night's swarm hits. */
export const ONSLAUGHT = {
  maxStartDay: 29,
  size: { base: 12, perDaySq: 1.1 },
  startHour: 18,
  arriveHour: 22.5,
  jitterGameHours: 1.5,
  releasePerSize: 1 / 80,
  maxAliveDesktop: 200,
}

/** A late-start night's swarm size (before the difficulty and nests). */
export const onslaughtSize = (day: number): number => Math.round(ONSLAUGHT.size.base + ONSLAUGHT.size.perDaySq * day * day)

export type Side = 'N' | 'E' | 'S' | 'W'
export const SIDES: Side[] = ['N', 'E', 'S', 'W']

export interface Swarm {
  index: number
  day: number
  /** Game hour it arrives (since day 1 00:00). */
  at: number
  /** Game hour the warning shows. */
  warnAt: number
  sides: Side[]
  size: number
  final: boolean
}

/** The whole calendar for one campaign (seeded: the same seed gives the same swarms). `hoursEarlier`: Radio Mast warns sooner. */
export function swarmCalendar(rnd: () => number, o: { difficulty?: Difficulty; hoursEarlier?: number; nestsDestroyed?: number; startDay?: number } = {}): Swarm[] {
  const d = HOLDFAST_DIFFICULTY[o.difficulty ?? 'hard']
  const nestMul = Math.pow(0.9, o.nestsDestroyed ?? 0)
  const out: Swarm[] = []
  const start = Math.floor(o.startDay ?? 1)
  if (o.difficulty === 'horde') {
    // the Horde: every night, from the first, swelling into the thousands
    for (let day = start, i = 0; day <= SWARMS.finalDay; day++, i++) {
      const final = day === SWARMS.finalDay
      const jitter = i === 0 || final ? 0 : (rnd() * 2 - 1) * ONSLAUGHT.jitterGameHours
      const at = (day - 1) * 24 + ONSLAUGHT.arriveHour + jitter
      const warn = (final ? SWARMS.finalWarnGameHours : SWARMS.warnGameHours) + (o.hoursEarlier ?? 0)
      const side = SIDES[Math.floor(rnd() * 4) % 4]
      out.push({ index: i, day, at, warnAt: at - warn, sides: final || day >= HORDE.allSidesFrom ? [...SIDES] : [side], size: Math.round(hordeSize(day) * (final ? HORDE.finalMul : 1) * nestMul), final })
    }
    return out
  }
  if (start > 1) {
    // a late start: a swarm every night from the start day to the last
    for (let day = start, i = 0; day <= SWARMS.finalDay; day++, i++) {
      const final = day === SWARMS.finalDay
      const jitter = i === 0 || final ? 0 : (rnd() * 2 - 1) * ONSLAUGHT.jitterGameHours
      const at = (day - 1) * 24 + ONSLAUGHT.arriveHour + jitter
      const warn = (final ? SWARMS.finalWarnGameHours : SWARMS.warnGameHours) + (o.hoursEarlier ?? 0)
      const side = SIDES[Math.floor(rnd() * 4) % 4]
      out.push({ index: i, day, at, warnAt: at - warn, sides: final ? [...SIDES] : [side], size: Math.round(onslaughtSize(day) * (final ? SWARMS.finalMul : 1) * d.swarmMul * nestMul), final })
    }
    return out
  }
  const days = [...SWARMS.schedule, SWARMS.finalDay]
  days.forEach((day, i) => {
    const final = day === SWARMS.finalDay
    const jitter = (rnd() * 2 - 1) * SWARMS.jitterGameHours
    const at = (day - 1) * 24 + SWARMS.arriveHour + (final ? 0 : jitter)
    const warn = (final ? SWARMS.finalWarnGameHours : SWARMS.warnGameHours) + (o.hoursEarlier ?? 0)
    const raw = SWARMS.size.base + SWARMS.size.perSwarm * i
    const side = SIDES[Math.floor(rnd() * 4) % 4]
    out.push({ index: i, day, at, warnAt: at - warn, sides: final ? [...SIDES] : [side], size: Math.round(raw * (final ? SWARMS.finalMul : 1) * d.swarmMul * nestMul), final })
  })
  return out
}

/** The next swarm not yet arrived at game hour `h` (null after the final). */
export function nextSwarm(cal: readonly Swarm[], h: number): Swarm | null {
  for (const s of cal) if (s.at > h) return s
  return null
}

/** The warning to show at hour `h` (null when none is due yet). */
export function swarmWarning(cal: readonly Swarm[], h: number): { swarm: Swarm; hoursLeft: number; text: string } | null {
  const s = nextSwarm(cal, h)
  if (!s || h < s.warnAt) return null
  const left = s.at - h
  const from = s.final ? 'every side' : ({ N: 'the north', E: 'the east', S: 'the south', W: 'the west' } as const)[s.sides[0]]
  return { swarm: s, hoursLeft: left, text: `${s.final ? 'The last swarm' : 'A swarm'} of about ${s.size} is coming from ${from}: ${Math.ceil(left)} h` }
}

/** Prowlers for one night (day = the day the night starts). 0 = none. */
export function prowlersTonight(day: number, rnd: () => number, difficulty: Difficulty = 'hard'): number {
  const d = HOLDFAST_DIFFICULTY[difficulty]
  if (day < d.prowlersFromDay) return 0
  if (rnd() >= SWARMS.prowlerChancePerNight) return 0
  const [a, b] = SWARMS.prowlerSize
  return Math.max(1, Math.round((a + Math.floor(rnd() * (b - a + 1))) * Math.max(1, d.swarmMul)))
}

/** Tim: the climbers' pile (C12.2) and bunkhouse infection (C12.3). */
export const PILE = { press: 12, pressSec: 6, openSec: 8, killsToCollapse: 6 }
export const BUNK_INFECT = { doorSec: 5, everySec: 10 }

/** A wall segment's pile state, stepped each frame. */
export interface Pile { pressT: number; openT: number; kills: number }
export const newPile = (): Pile => ({ pressT: 0, openT: 0, kills: 0 })
/** `pressing`: zombies at this segment now. Returns true while runners can climb over. */
export function stepPile(p: Pile, pressing: number, dt: number): boolean {
  if (p.openT > 0) { p.openT = Math.max(0, p.openT - dt); if (p.openT === 0) { p.pressT = 0; p.kills = 0 } return p.openT > 0 }
  p.pressT = pressing >= PILE.press ? p.pressT + dt : 0
  if (p.pressT >= PILE.pressSec) { p.openT = PILE.openSec; p.kills = 0; return true }
  return false
}
/** A zombie in the pile died: enough kills collapse it. */
export function pileKill(p: Pile): void { if (p.openT > 0 && ++p.kills >= PILE.killsToCollapse) { p.openT = 0; p.pressT = 0; p.kills = 0 } }

/** Bunkhouse infection: seconds a zombie has stood at the door -> sleepers turned so far. */
export function sleepersTurned(doorSec: number, sleepers: number): number {
  if (doorSec < BUNK_INFECT.doorSec) return 0
  return Math.min(sleepers, 1 + Math.floor((doorSec - BUNK_INFECT.doorSec) / BUNK_INFECT.everySec))
}

/** Tim: holding a swarm (C12.4) and how the Holdfast falls. */
/** Tim: holding a swarm. deskMendPerDay: the Command Desk's health patched back each dawn; deskPerRepairPt: more for
 *  each repair point the Workshop and mechanics made that day. */
export const HOLD = { moraleHeld: 10, moraleDays: 2, standingPerFighter: 25, commandDeskHp: 2000, deskMendPerDay: 300, deskPerRepairPt: 10 }
export function holdfastFallen(o: { deskHp: number; alive: number }): boolean { return o.deskHp <= 0 || o.alive <= 0 }

/** Tim: letting a swarm in. releasePerSec = how many step out of the dark each second; maxAlive = how many of a
 *  swarm walk at once (the rest wait their turn: phones); runnerShare = how many are runners. */
export const SWARM_RUN = { releasePerSec: 2.5, maxAlive: 110, runnerShare: 0.15, spreadM: 4 }

/** Tim: guards (the Guard job) shoot from the walls during a swarm: kills a second each, and rounds a kill (from the
 *  colony's ammo; with none they only watch). */
export const GUARDS = { killsPerSec: 0.15, roundsPerKill: 3 }

/** How many the guards kill this step (a whole number; `carry` keeps the fraction between steps). */
export function guardKills(guards: number, dt: number, carry: number): { kills: number; carry: number } {
  const want = carry + guards * GUARDS.killsPerSec * dt
  const kills = Math.floor(want)
  return { kills, carry: want - kills }
}
