import { BODYCAM_POSTFX } from './postfx.ts'

// A muzzle flash is over in a few milliseconds, far quicker than the shutter.
// Whatever it lights is caught sharp, like a strobe, while the lamps and the
// torch go on streaking through the rest of the exposure.

/** The most light a matt white surface facing the flash can send back, which no
 * wall or shirt exceeds. `distance` in metres. Three's own point light falloff:
 * keep the shader in modules/postfx.ts the same. */
export function strobeLight(intensity: number, distance: number, decay: number, range: number): number {
  const window = Math.max(0, 1 - (distance / range) ** 4)
  return intensity * window * window / Math.max(distance ** decay, 0.01) / Math.PI
}

/** Whether the picture being drawn has the shot inside its exposure. After that
 * the flash is only an afterglow, and streaks like any other light. */
export class Strobe {
  private age = Infinity
  private pending = false
  private readonly shutter: number

  constructor(shutter = BODYCAM_POSTFX.smear.shutter) {
    this.shutter = shutter
  }

  fire() {
    this.pending = true
    this.age = 0
  }

  /** Once per draw. The first draw after a shot always counts, even a slow one. */
  advance(dt: number): boolean {
    if (!this.pending) this.age += dt
    this.pending = false
    return this.age < this.shutter
  }
}
