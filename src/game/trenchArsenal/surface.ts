// Small pure pieces of the trench adapter: the wear tiles' averages, the lens mapping between the
// view model's camera and the world camera, where the floor is. No three import, so node tests it.
import { budget, finishTile, type Quality } from '../../shared/arsenal/finish.ts'
import type { Wear } from './profiles.ts'

/** Normalise the shared Quality names: Fogline's settings use the same four. */
export const quality = (q: string): Quality => (q === 'low' || q === 'medium' || q === 'high' ? q : 'auto')

/** Side of the wear tiles (shared budget: 128 on auto and low, 256 above; never more than 512). */
export const tileSide = (q: Quality) => Math.min(512, budget(q).side)

/** Average roughness (G) and metalness (B) of a finish tile, 0..1, so the stock average can be kept. */
export function tileMeans(bytes: Uint8Array): { rough: number; metal: number } {
  let g = 0, b = 0
  const n = bytes.length / 4
  for (let i = 0; i < bytes.length; i += 4) { g += bytes[i + 1]; b += bytes[i + 2] }
  return { rough: g / n / 255, metal: b / n / 255 }
}

/** The surface tile for a wear, with what to set the material to so its average matches the stock. */
export function wearTile(w: Wear, q: Quality, stock: { roughness: number; metalness: number }) {
  const tile = finishTile(w.finish, q, w.seed)
  const mean = tileMeans(tile.surface)
  const metal = w.finish === 'blued' || w.finish === 'brass'
  return {
    side: tile.side,
    surface: tile.surface,
    metal,
    roughness: Math.min(1.6, (stock.roughness * w.rough) / Math.max(0.05, mean.rough)),
    metalness: metal ? Math.min(1, (stock.metalness * w.metal) / Math.max(0.05, mean.metal)) : stock.metalness,
  }
}

/** The view model is drawn with its own fixed lens. A point at view-space (x, y, z) shows at the same
 *  place on screen through the world camera when x and y are scaled by this (z kept). */
export function lensScale(worldFov: number, viewFov: number): number {
  const t = (f: number) => Math.tan((Math.min(170, Math.max(1, f)) * Math.PI) / 360)
  return t(worldFov) / t(viewFov)
}

/** Where the floor is under the player. The eye height gives it standing; a ray at the ground gives it
 *  crouched or prone (the eye is lower then, so eye - standing height is too low). Take the higher. */
export function floorBelow(eyeY: number, standing: number, ground: number | null): number {
  const guess = eyeY - standing
  return ground === null || !Number.isFinite(ground) || ground > eyeY ? guess : Math.max(guess, ground)
}

/** Smoothed velocity from successive positions (m/s): what the wearer adds to a thrown case. */
export class Velocity {
  x = 0
  z = 0
  private px = NaN
  private pz = NaN
  step(dt: number, x: number, z: number): void {
    if (dt <= 0) return
    if (Number.isNaN(this.px)) { this.px = x; this.pz = z; return }
    const vx = (x - this.px) / dt, vz = (z - this.pz) / dt
    this.px = x; this.pz = z
    // a respawn or a teleport is not a walk
    if (Math.hypot(vx, vz) > 12) { this.x = this.z = 0; return }
    const k = 1 - Math.exp(-dt * 10)
    this.x += (vx - this.x) * k
    this.z += (vz - this.z) * k
  }
}

/** How long the stock flash stays hidden once the shared flash took the shot (s). */
export const STOCK_FLASH_HIDE = 0.12
