// What the Gore setting does to the newer effects (plan Step 92): the Brute's armour coming off, the Mudborn, and
// men burning to death under the flamethrower. Plain code: no three, no page.

export type GoreLevel = 'full' | 'reduced' | 'off'

export interface GoreFx {
  /** Blood where a Brute's plate was riveted on, when it is shot off (0 none .. 1 full spray, with a wound mark). */
  plateBlood: number
  /** How much of the dead the Mudborn is made of shows through its mud (0 all mud). */
  mudFlesh: number
  /** Hitting its glowing spots throws out wet, bloody muck (else grey mud). */
  bossIchor: boolean
  /** Flames on a burning body: tongues each (1..3) and their size. */
  burnTongues: number
  burnSize: number
}

/** Tim: change these. */
export const GORE_FX: Record<GoreLevel, GoreFx> = {
  full: { plateBlood: 1, mudFlesh: 0.7, bossIchor: true, burnTongues: 3, burnSize: 1 },
  reduced: { plateBlood: 0.35, mudFlesh: 0.25, bossIchor: false, burnTongues: 2, burnSize: 0.75 },
  off: { plateBlood: 0, mudFlesh: 0, bossIchor: false, burnTongues: 1, burnSize: 0.55 },
}

export function goreFx(level: string): GoreFx {
  return GORE_FX[level as GoreLevel] ?? GORE_FX.full
}
