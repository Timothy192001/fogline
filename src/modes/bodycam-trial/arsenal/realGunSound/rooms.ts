// Which room a shot is fired in, and what a case lands on. The module casts a
// handful of rays from the chest; these rules turn the distances into one of
// the four acoustic rooms. Metres. No three import.
import type { RoomKind, Surface } from './synth.ts'

/** Distances to the nearest solid along each axis, from the chest. Infinity
 * (or anything past `PROBE.range`) means nothing answered. */
export interface RoomProbe { left: number; right: number; up: number; down: number; ahead: number; behind: number }
export type ProbeAxis = keyof RoomProbe
export const PROBE_AXES: readonly ProbeAxis[] = ['down', 'left', 'right', 'up', 'ahead', 'behind']

export const PROBE = {
  /** Longest ray. Beyond this a wall is too far to colour the shot. */
  range: 30,
  /** One ray per this many seconds, round robin over the axes. */
  interval: 0.09,
  /** A new room must win this many consecutive sweeps. */
  confirm: 2,
  /** Open sky: no ceiling within this height. */
  sky: 14,
  /** A tall shaft: floor to ceiling at least this. */
  shaft: 5.5,
  /** Wall to wall at most this for a corridor, with at least `run` of length. */
  narrow: 5,
  run: 9,
} as const

const far = (d: number) => !Number.isFinite(d) || d >= PROBE.range

/** The acoustic room for one sweep of the probe. */
export function classifyRoom(p: RoomProbe): RoomKind {
  if (far(p.up)) {
    // No ceiling at all and nothing close all round: open air. A missing
    // ceiling hit inside narrow walls is more likely a stair void.
    const enclosed = [p.left, p.right, p.ahead, p.behind].filter(d => !far(d) && d < 6).length
    return enclosed >= 3 ? 'stairwell' : 'outdoor'
  }
  const height = p.up + (far(p.down) ? 1.4 : p.down)
  if (p.up >= PROBE.sky) return 'outdoor'
  if (height >= PROBE.shaft) return 'stairwell'
  const width = (far(p.left) ? PROBE.range : p.left) + (far(p.right) ? PROBE.range : p.right)
  const run = (far(p.ahead) ? PROBE.range : p.ahead) + (far(p.behind) ? PROBE.range : p.behind)
  if (width <= PROBE.narrow && run >= PROBE.run) return 'corridor'
  // A long room narrow the other way round is a corridor seen side on.
  if (run <= PROBE.narrow && width >= PROBE.run) return 'corridor'
  return 'tiled'
}

/** Holds the current room until another has won `confirm` sweeps in a row,
 * so a doorway or a passing body does not flick the reverb. */
export class RoomTracker {
  room: RoomKind
  private candidate: RoomKind
  private wins = 0
  readonly probe: RoomProbe = { left: Infinity, right: Infinity, up: Infinity, down: Infinity, ahead: Infinity, behind: Infinity }
  private next = 0
  private seen = 0

  constructor(start: RoomKind = 'corridor') {
    this.room = start
    this.candidate = start
  }

  /** Axis to cast next. */
  axis(): ProbeAxis {
    return PROBE_AXES[this.next]
  }

  /** Record a ray's distance (Infinity for no hit). Returns true when the room changed. */
  record(axis: ProbeAxis, distance: number): boolean {
    this.probe[axis] = Number.isFinite(distance) && distance >= 0 ? distance : Infinity
    this.next = (PROBE_AXES.indexOf(axis) + 1) % PROBE_AXES.length
    this.seen |= 1 << PROBE_AXES.indexOf(axis)
    if (this.next !== 0 || this.seen !== (1 << PROBE_AXES.length) - 1) return false
    // Nothing answered in any direction: no level is loaded. Keep the room.
    if (PROBE_AXES.every(a => far(this.probe[a]))) return false
    const kind = classifyRoom(this.probe)
    if (kind === this.room) {
      this.candidate = kind
      this.wins = 0
      return false
    }
    this.wins = kind === this.candidate ? this.wins + 1 : 1
    this.candidate = kind
    if (this.wins < PROBE.confirm) return false
    this.room = kind
    this.wins = 0
    return true
  }
}

/** What a floor is made of, from its mesh or material name (or an explicit
 * `userData.surface` passed in as the first name). */
export function surfaceOf(...names: (string | undefined)[]): Surface {
  const text = names.filter(Boolean).join(' ').toLowerCase()
  if (/\b(soft|grass|earth|dirt|mud|gravel|soil|lawn|courtyard ground|sand|carpet|rug|mattress)\b/.test(text)) return 'soft'
  if (/\b(wood|timber|board|plank|parquet|herringbone|floorboard)/.test(text)) return 'wood'
  return 'tile'
}

/** Whether a scene object is part of the building, by name. Anything else
 * (zombies, the partner, effects, the viewmodel) is left out of the rays. */
export function isArchitecture(name: string): boolean {
  return /asylum|corridor|ward|floor|wall|ceiling|basement|boiler|laundry|morgue|courtyard|chapel|gate|stair|balcony|office|records|hall|room|wing|nurse|hydro|building|level|map/i.test(name)
}
