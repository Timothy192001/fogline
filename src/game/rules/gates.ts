// Gates you buy open (plan Step 22): plain rules, tested. Hold the Line starts with part of the line open;
// each gate opens more of it for Pay, and zombies only come out of the fog in front of the open parts.
// Areas here are spans of the line (x, m) for now; later areas (support line, dugout, ruin) add their own.

import { DUGOUT, stairY } from './dugout.ts'
import { RUIN } from './ruin.ts'

export interface GateDef {
  id: string
  /** What the prompt calls it: "open the way west". */
  label: string
  cost: number
  /** Areas it opens. */
  opens: string[]
  /** Where it stands: x along the line (and z, for a gate across a trench running back). */
  x: number
  z?: number
  /** 'x': a barrier across the fire trench (facing along it); 'z': across a trench running back from it. */
  facing?: 'x' | 'z'
  /** Width of the opening and the floor height at the gate, when not the usual trench (the dugout door). */
  w?: number
  y?: number
  /** 'wire': not a plank barrier but a coil of wire (the ruin's door: ruin.ts draws it). */
  kind?: 'wire'
}

export interface SpanDef { id: string; x0: number; x1: number }

/** Tim: the gates and the parts of the line they open. `start`: open from the beginning. */
export const GATES = {
  start: ['line'],
  spans: [
    { id: 'line', x0: -52, x1: 100 },
    { id: 'line-west', x0: -100, x1: -52 },
  ] as SpanDef[],
  list: [
    { id: 'west', label: 'clear the way west', cost: 750, opens: ['line-west'], x: -52 },
    { id: 'comm', label: 'open the communication trench', cost: 1000, opens: ['support'], x: 6, z: 1.75, facing: 'z' },
    { id: 'hq', label: 'open the HQ dugout', cost: DUGOUT.cost, opens: ['hq'], x: DUGOUT.x, z: DUGOUT.doorZ + 0.12, facing: 'z', w: DUGOUT.stairW, y: stairY(DUGOUT.doorZ + 0.12) },
    { id: 'ruin', label: 'pay a sapper to cut the wire', cost: RUIN.cost, opens: ['ruin'], x: RUIN.door.x, z: RUIN.z1, kind: 'wire' },
  ] as GateDef[],
}

export type OpenResult = 'opened' | 'poor' | 'already' | 'unknown'

export class GateState {
  readonly openGates = new Set<string>()
  readonly openAreas = new Set<string>(GATES.start)

  /** Try to open gate `id`, paying through `spend` (the wallet's; false: can't afford, nothing taken). */
  open(id: string, spend: (cost: number, why: string) => boolean): OpenResult {
    const g = GATES.list.find((d) => d.id === id)
    if (!g) return 'unknown'
    if (this.openGates.has(id)) return 'already'
    if (!spend(g.cost, `gate ${id}`)) return 'poor'
    this.openGates.add(id)
    for (const a of g.opens) this.openAreas.add(a)
    return 'opened'
  }

  isOpen(area: string): boolean { return this.openAreas.has(area) }

  /** Open spans of the line, merged where they touch: [[x0, x1], ...]. */
  spans(): [number, number][] {
    const s = GATES.spans.filter((d) => this.openAreas.has(d.id)).map((d) => [d.x0, d.x1] as [number, number]).sort((a, b) => a[0] - b[0])
    const out: [number, number][] = []
    for (const [a, b] of s) {
      const last = out[out.length - 1]
      if (last && a <= last[1] + 0.01) last[1] = Math.max(last[1], b)
      else out.push([a, b])
    }
    return out
  }

  /** The open stretch of the line holding x (null if x is in a closed part). */
  spanAt(x: number): [number, number] | null {
    for (const s of this.spans()) if (x >= s[0] && x <= s[1]) return s
    return null
  }

  /** Where along the line a zombie may come from: `roll` 0..1 spread over all open spans by length. */
  spawnX(roll: number, margin = 4): number {
    const s = this.spans().map(([a, b]) => [a + margin, b - margin] as [number, number]).filter(([a, b]) => b > a)
    const total = s.reduce((n, [a, b]) => n + (b - a), 0)
    let r = roll * total
    for (const [a, b] of s) { if (r <= b - a) return a + r; r -= b - a }
    return s.length ? s[s.length - 1][1] : 0
  }

  reset(): void { this.openGates.clear(); this.openAreas.clear(); for (const a of GATES.start) this.openAreas.add(a) }
}
