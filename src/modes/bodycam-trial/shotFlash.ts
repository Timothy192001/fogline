// No two rounds burn alike. The hall, the gloves and the flame at the muzzle
// all ask for the same shot by its number, so they agree without sharing any
// state. No three import, so node can test it.
export const SHOT_FLASH = {
  /** Against the one flash the lighting module makes for every shot. */
  usual: 0.9,
  /** How far an ordinary shot strays from that, and the rare extra at the ends. */
  stray: 0.16,
  extreme: 0.25,
  /** Linear RGB. Little unburnt powder glows orange, a big flare burns paler. */
  weak: [1, 0.44, 0.13],
  strong: [1, 0.565, 0.235],
} as const

export type RGB = readonly [number, number, number]

/** `strength` scales light, `color` is its hue at full red, and `size` scales
 * the flame. */
export interface ShotFlash { strength: number; color: RGB; size: number }

/** Steps of the golden ratio never repeat, and always land well away from the
 * last shot. The offset makes the first round out of the pistol a big one. */
const roll = (shot: number) => (0.27 + shot * 0.6180339887) % 1

export function shotFlash(shot: number): ShotFlash {
  const a = 2 * roll(shot) - 1
  const { usual, stray, extreme, weak, strong } = SHOT_FLASH
  const strength = usual + stray * a + extreme * a ** 3
  const heat = (a + 1) / 2
  const mix = (i: 0 | 1 | 2) => weak[i] + (strong[i] - weak[i]) * heat
  return { strength, color: [mix(0), mix(1), mix(2)], size: Math.sqrt(strength) }
}
