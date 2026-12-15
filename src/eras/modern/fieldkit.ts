// WW map pass in Holdfast: Fogline's terrain-pass kit (engine/fieldkit.ts, baked in Blender) on the land round
// Ridgeway: shattered dead trees and broken field fences on the open rise between the town and the wood, ruined
// farmhouses up on the hills. Merged per material (4 draw calls), not solid, every tier (fewer on Low).
import type * as THREE from 'three'
import { placeField, fieldPose, mulberry, scatter, type FieldProp } from '../../engine/fieldkit.ts'
import { terrainAt } from './terrain.ts'
import type { Tracker } from '../../genre/track.ts'

export const HOLDFAST_FIELD = {
  snags: { low: 8, medium: 18, high: 28 } as Record<string, number>,
  fences: { low: 4, medium: 10, high: 16 } as Record<string, number>,
  /** The open edge round the town (m from the centre, the larger of |x| and |z|): the town ends at 80, the wood starts
   *  at 84 and hides anything deeper in, so the kit stands along the wood's edge where it is seen from the streets. */
  ring: [77, 92] as [number, number],
  /** Ruined farmhouses on the wood's edge, facing the town (x, z, yaw, which). */
  ruins: [[-95, -48, 1.57, 0], [95, 50, -1.57, 1], [50, -95, 0, 1], [-50, 96, 3.14, 0], [96, -50, -1.4, 0], [-96, 50, 1.7, 1]] as [number, number, number, number][],
  /** Daylight tint on the baked photo colour (the night grade darkens it with the rest). */
  tint: 0xb4aca2,
  /** Keep off the roads out of town (half width, m). */
  road: 7,
}

/** Is (x, z) on a road leaving town (the swarm entries come in along these)? */
function onExitRoad(x: number, z: number, pad: number): boolean {
  const R = HOLDFAST_FIELD.road + pad
  // roads run between the 40 m blocks: every 50 m from -75 (TOWN cell 40 + road 10)
  for (let k = -75; k <= 75; k += 50) if (Math.abs(x - k) < R || Math.abs(z - k) < R) return true
  return false
}

export function placeHoldfastField(t: Tracker, parent: THREE.Object3D, tier: 'low' | 'medium' | 'high'): void {
  const F = HOLDFAST_FIELD, r = mulberry(2029), poses: [FieldProp, THREE.Matrix4][] = []
  const ringAt = (): [number, number] => {
    // a square ring (the town is square): pick a side, a place along it and a depth
    const side = Math.floor(r() * 4), along = (r() - 0.5) * 2 * F.ring[1], d = F.ring[0] + r() * (F.ring[1] - F.ring[0])
    return side === 0 ? [along, -d] : side === 1 ? [d, along] : side === 2 ? [along, d] : [-d, along]
  }
  const ok = (pad: number) => (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z)) > F.ring[0] && !onExitRoad(x, z, pad)
  scatter(poses, r, F.snags[tier], ['snag_a', 'snag_b', 'snag_c'], ringAt, ok(0), terrainAt)
  scatter(poses, r, F.fences[tier], ['fence'], ringAt, ok(2), terrainAt)
  for (const [x, z, yaw, k] of F.ruins) poses.push([k ? 'ruin_b' : 'ruin_a', fieldPose(x, terrainAt(x, z) - 0.2, z, yaw)])
  void placeField(parent, poses, { tint: F.tint, alive: () => !t.disposed, castShadow: tier === 'high', envMapIntensity: 0.6 }).then((ms) => { for (const m of ms) t.track(m) })
}
