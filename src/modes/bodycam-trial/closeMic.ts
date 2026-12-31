// What the vest microphone makes of a mouth right in front of it. Metres and
// decibels. No Web Audio here, so node can test it.
//
// A panner stops getting louder inside its reference distance, so a zombie
// screaming into the lens came through no louder than one across the hall.
export const CLOSE_MIC = {
  /** The zombies' reference distance. From here in, this takes over. */
  field: 1.3,
  /** The lips stand this far ahead of the head joint. */
  lips: 0.1,
  /** No louder than this near, or one scream would bury the fight. */
  nearest: 0.38,
  /** Low end the vest picks up from a chest against it, and where it starts. */
  boom: 7,
  boomFrom: 0.9,
  boomBelow: 220, // Hz
  /** Share of the voice that gets past the automatic gain, which would
   * otherwise turn most of this straight back down.
   * Much more and a scream drowns the pistol. */
  direct: 0.15,
} as const

const C = CLOSE_MIC

export interface CloseVoice { /** On top of the panner's own falloff. */ gain: number; boom: number; direct: number }

/** `distance` is from the head joint to the microphone. */
export function closeVoice(distance: number): CloseVoice {
  const lips = Number.isFinite(distance) ? Math.min(C.field, Math.max(C.nearest, distance - C.lips)) : C.field
  const near = Math.min(1, Math.max(0, (C.boomFrom - lips) / (C.boomFrom - C.nearest)))
  const press = near * near * (3 - 2 * near)
  // Sound pressure falls as one over the distance. The echo does not: the
  // hall hears the same scream wherever the microphone is.
  return { gain: C.field / lips, boom: C.boom * press, direct: C.direct * press }
}
