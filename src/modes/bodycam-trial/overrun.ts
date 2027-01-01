// A charging zombie throws itself at where the player stood. Step aside late
// enough and it goes past, then has to pull up and turn round.
// Metres, seconds and radians. No three import, so node can test it.
export const OVERRUN = {
  commit: 2.2, // from this close it stops steering for the player
  aim: 0.2, // but only once it is running straight at them,
  pace: 2.2, // and this fast
  turn: 0.9, // how hard it can still turn, against 4.6 in the open
  miss: 0.8, // further off its nose than this and it cannot take hold
  skid: 0.25, // turn once it is past. Its weight carries it straight on,
  brake: 2.4, // and the run dies away at this rate per second
  stopped: 0.75, // slower than this and it can turn for another go
} as const

/** `open` steers freely, `thrown` has picked its line, `past` has missed. */
export type Rush = 'open' | 'thrown' | 'past'

/** `error` is the angle from its heading to the player. */
export function nextRush(rush: Rush, distance: number, error: number, speed: number, reach: number): Rush {
  const off = Math.abs(error)
  if (rush === 'open') {
    return distance < OVERRUN.commit && distance > reach && off < OVERRUN.aim && speed > OVERRUN.pace ? 'thrown' : 'open'
  }
  if (rush === 'thrown' && (off > Math.PI / 2 || (distance < reach && off > OVERRUN.miss))) return 'past'
  return rush
}
