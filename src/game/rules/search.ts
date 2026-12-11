// Searching (plan Step 59): crates, dugout shelves, packs on the dead in no-man's-land, the farm's cupboards.
// Hold use to search; crouched is careful (slower, quiet), standing is quick (faster, loud). Searched spots are marked
// and refill at the next dusk. Plain code: no three, no page, so it can be tested.
import { NET } from './trenchnet.ts'
import { DUGOUT } from './dugout.ts'
import { RUIN } from './ruin.ts'

/** The fire trench's back wall (z, m): map.ts T.back (kept here so this file stays plain). */
const TRENCH_BACK = 1.0

export type Place = 'crate' | 'shelf' | 'pack' | 'cupboard' | 'plane' | 'artillery' | 'post'

/** One searchable spot: what it is, where (x, z), which way it faces, which area it's in (for Step 60's loot). */
export interface Spot { id: string; place: Place; x: number; z: number; yaw: number; area: 'trench' | 'support' | 'dugout' | 'field' | 'ruin' | 'raid' }

/** Tim: change these. */
export const SEARCH = {
  /** Seconds to search: careful (crouched) and quick (standing). */
  time: { careful: 4, quick: 2 },
  /** The noise it makes (m it carries, loudness 0..1; footsteps: walk 6 m, sprint 14 m). */
  noise: { careful: [3, 0.25], quick: [10, 0.55] } as Record<'careful' | 'quick', [number, number]>,
  /** How close you must be (m). */
  reach: 1.4,
  spots: [
    // ammunition and supply crates against the fire trench's back wall (clear of the racks, posts, ladders and dugouts)
    { id: 'crate-t1', place: 'crate', x: -57, z: TRENCH_BACK - 0.3, yaw: 0, area: 'trench' },
    { id: 'crate-t2', place: 'crate', x: -35, z: TRENCH_BACK - 0.3, yaw: 0, area: 'trench' },
    { id: 'crate-t3', place: 'crate', x: -20, z: TRENCH_BACK - 0.3, yaw: 0, area: 'trench' },
    { id: 'crate-t4', place: 'crate', x: 52, z: TRENCH_BACK - 0.3, yaw: 0, area: 'trench' },
    { id: 'crate-t5', place: 'crate', x: 62, z: TRENCH_BACK - 0.3, yaw: 0, area: 'trench' },
    // the support line
    { id: 'crate-s1', place: 'crate', x: -24, z: NET.support.z + 0.5, yaw: Math.PI, area: 'support' },
    { id: 'crate-s2', place: 'crate', x: 3, z: NET.support.z + 0.5, yaw: Math.PI, area: 'support' },
    // shelf cupboards in the HQ dugout
    { id: 'shelf-1', place: 'shelf', x: -13.6, z: DUGOUT.room.z0 + 0.25, yaw: Math.PI, area: 'dugout' },
    { id: 'shelf-2', place: 'shelf', x: -8.6, z: DUGOUT.room.z1 - 0.25, yaw: 0, area: 'dugout' },
    // packs on the dead out in no-man's-land, between and beyond the wire
    { id: 'pack-1', place: 'pack', x: -35, z: -10, yaw: 0.4, area: 'field' },
    { id: 'pack-2', place: 'pack', x: 12, z: -17.5, yaw: 2.2, area: 'field' },
    { id: 'pack-3', place: 'pack', x: 47, z: -28, yaw: -1.1, area: 'field' },
    { id: 'pack-4', place: 'pack', x: -6, z: -36, yaw: 3.0, area: 'field' },
    { id: 'pack-5', place: 'pack', x: 29, z: -46, yaw: 1.5, area: 'field' },
    { id: 'pack-6', place: 'pack', x: -58, z: -33, yaw: -2.4, area: 'field' },
    // cupboards in the ruined farm
    { id: 'cupboard-1', place: 'cupboard', x: RUIN.x0 + 1.6, z: RUIN.z0 + 2.2, yaw: Math.PI / 2, area: 'ruin' },
    { id: 'cupboard-2', place: 'cupboard', x: RUIN.x1 - 0.7, z: RUIN.z0 + 3.5, yaw: -Math.PI / 2, area: 'ruin' },
    { id: 'cupboard-3', place: 'cupboard', x: (RUIN.x0 + RUIN.x1) / 2 + 2, z: RUIN.z0 + 0.6, yaw: 0, area: 'ruin' },
    // Step 81: the raid targets (rules/raids.ts): searchable only on a night they're chosen
    { id: 'plane-1', place: 'plane', x: 34.6, z: -69.6, yaw: 0.4, area: 'raid' },
    { id: 'plane-2', place: 'plane', x: 39.5, z: -71.0, yaw: -1.2, area: 'raid' },
    { id: 'guns-1', place: 'artillery', x: -75.2, z: -75.4, yaw: 1.3, area: 'raid' },
    { id: 'guns-2', place: 'artillery', x: -68.8, z: -75.0, yaw: -1.4, area: 'raid' },
    { id: 'guns-3', place: 'artillery', x: -72.0, z: -81.0, yaw: 0, area: 'raid' },
    { id: 'post-1', place: 'post', x: 60.9, z: -97.3, yaw: 2.6, area: 'raid' },
    { id: 'post-2', place: 'post', x: 63.0, z: -97.6, yaw: -0.6, area: 'raid' },
  ] as Spot[],
}

export type Way = 'careful' | 'quick'

export const searchWay = (crouched: boolean): Way => (crouched ? 'careful' : 'quick')

/** Which spots have been searched tonight (they refill at dusk). */
export class Searched {
  private done = new Set<string>()
  has(id: string): boolean { return this.done.has(id) }
  mark(id: string): void { this.done.add(id) }
  /** Dusk: everything can be searched again. */
  reset(): void { this.done.clear() }
  get count(): number { return this.done.size }
}

