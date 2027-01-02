import { SHUTTER } from './rollingShutter.ts'

// A muzzle flash is over long before the sensor has read all its rows. The top
// rows are read first, so a flash late in the readout misses them: that strip
// of the picture still shows the dark hall. Fractions of the picture height
// from the top, and seconds. No three import, so node can test it.
export const FLASH_BAND = {
  burn: 0.0026, // the bright part of the flash. Longer softens the edge.
  least: 0.12, // rows missed, from shot to shot. The middle of the picture,
  most: 0.38, // where the target is, always catches the flash.
  hold: 1 / 60, // one drawn frame at 60 fps, the same time on faster screens
} as const

/** Rows this shot misses. Neighbouring shots never land close together. */
export function missedRows(shot: number): number {
  const spread = (shot * 0.618034) % 1
  return FLASH_BAND.least + (FLASH_BAND.most - FLASH_BAND.least) * spread
}

/** Height of the edge. The rows read while the powder burns catch part of it. */
export const edgeHeight = (): number => FLASH_BAND.burn / SHUTTER.readout

/** Share of the flash a row catches. Matches the shader in modules/flashBand.ts. */
export function caught(row: number, missed: number): number {
  return Math.min(1, Math.max(0, (row - missed) / edgeHeight() + 0.5))
}

/** Times the band from the first frame drawn after a shot, however long that
 * frame took, so it always falls on the brightest one. */
export class BandClock {
  private age = Infinity
  private pending = false

  fire() { this.pending = true }

  /** Call once per drawn frame. True while the strip should show. */
  advance(dt: number): boolean {
    this.age = this.pending ? 0 : this.age + Math.max(0, dt)
    this.pending = false
    return this.age < FLASH_BAND.hold * 0.9 // a 60 fps screen is never exact
  }
}
