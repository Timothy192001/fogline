// How the camera exposes a zombie in a flashlight. The walls dim the beam hard
// up close (meterBeam in asylumMaterials.ts), or plaster at arm's length would
// burn out. A zombie metered that way fades as it charges, until it is darker
// than the door behind it. Bodies are far darker than plaster, so they can take
// more light. No three import, so node can test it.
export const BODY_METER = {
  /** Beam level, as three's spotlight colour, that a body takes undimmed at any
   * range. Highlights roll off over the next 3. Lower, and it dims for a moment
   * around 4.5 m, where the walls' metering lets go. Higher burns out faces. */
  floor: 19,
} as const

/** The line of meterBeam this lifts. */
export const WALL_KNEE = 'float knee = 3.0 + 0.7 * dot(delta, delta);'

/** Takes a fragment shader that meterBeam has already been through. A half-sphere
 * cone is the light off the walls (modules/bounce.ts), which stays as it was. */
export function meterBody(shader: string, floor: number = BODY_METER.floor): string {
  return shader.replace(WALL_KNEE, line => `${line}
          if (lamp.coneCos > 0.01) knee = max(knee, ${floor.toFixed(1)});`)
}
