// The wearer's hands and pistol, in the way of their own chest light. Metres,
// in camera space. No three import, so node can test it.
import { framedDepth } from './weaponAnim.ts'

export const HAND_SHADOW = {
  /** How far in front of the lens the grip really is. The wide lens has the
   * pistol drawn much closer, level with the lamp, where it could shade nothing. */
  reach: 0.62,
  /** The drawn pistol also rides above the lamp. Held out, it sits level with it,
   * and its shadow stays off the faces down the hall. */
  drop: 0.13,
  /** Radius of the smallest piece worth casting. */
  smallest: 0.018,
}

type Matrix = ArrayLike<number> // sixteen numbers by column, as in three
type Vec = readonly [number, number, number]

/** From where the hands are drawn to where they block the light, in world axes. */
export function heldOut(fov: number, camera: Matrix, config = HAND_SHADOW): Vec {
  const y = -config.drop, z = -Math.max(0, config.reach - framedDepth(fov))
  return [camera[4] * y + camera[8] * z, camera[5] * y + camera[9] * z, camera[6] * y + camera[10] * z]
}

/** Move an object already in the lamp's view by a step in world axes. */
export function carry(modelView: { [at: number]: number }, lampView: Matrix, [x, y, z]: Vec): void {
  for (let i = 0; i < 3; i++) modelView[12 + i] += lampView[i] * x + lampView[4 + i] * y + lampView[8 + i] * z
}
