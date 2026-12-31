// Where the period additions are found, and the shoulder stock's peg. They come into the game through
// the existing pickup flow (ground.ts): each lies on the duckboards as a dropped gun does, with a TAKE
// prompt, and swaps for what you carry as any dropped gun would. Plain rules (no three), so node tests them.
import { NET } from '../../rules/trenchnet.ts'
import { DUGOUT } from '../../rules/dugout.ts'
import type { GunDef, GunId } from '../../rules/guns.ts'
import { VARIANTS, fitStock, unfitStock, variantOf, type VariantKey } from './variants.ts'

export interface Cache {
  variant: VariantKey
  /** Where it lies (x, y floor, z) and which way it points (rad). */
  at: readonly [number, number, number]
  yaw: number
  /** Rounds in the gun and spare, as a find (half the spare, as search finds give). */
  spareShare: number
}

/** Tim: the finds. The carbine: on the support trench's duckboards by the back wall, west of the
 *  tonic stand (a cavalryman's, left when the horses went back). The officer's pistol: on the floor
 *  of the HQ dugout, under the peg its shoulder stock hangs from. */
export const CACHES: readonly Cache[] = [
  { variant: 'carbine', at: [-22, NET.floor, NET.support.z + 0.42], yaw: 0.25, spareShare: 0.5 },
  { variant: 'officer', at: [-10.9, DUGOUT.stair.bottom, DUGOUT.room.z1 - 0.55], yaw: -0.4, spareShare: 0.5 },
]

/** The peg on the dugout's back wall the wooden shoulder stock hangs from. */
export const STOCK_PEG = {
  at: [-9.8, DUGOUT.stair.bottom + 1.2, DUGOUT.room.z1 - 0.005] as const,
  /** How close you have to be to clip it on or off (m). */
  radius: 1.4,
}

export type StockAction = 'fit' | 'unfit'

/** What the peg offers someone carrying `owned` with `plain` the pistol's def (null if not carried). */
export function stockAction(owned: readonly GunId[], plain: GunDef | null): StockAction | null {
  if (!plain || !owned.includes('semi')) return null
  const v = variantOf(plain)
  return v === 'officer' ? 'fit' : v === 'officerStocked' ? 'unfit' : null
}

export function stockLabel(a: StockAction): string {
  return a === 'fit' ? "clip the wooden stock onto the officer's pistol" : "unclip the shoulder stock and hang it on the peg"
}

export function stockDone(a: StockAction): string {
  return a === 'fit' ? 'Shoulder stock fitted: hold it at the shoulder' : 'Shoulder stock back on its peg'
}

/** The pistol's def after the peg's action. */
export function stockSwap(a: StockAction, plain: GunDef): GunDef {
  return a === 'fit' ? fitStock(plain) : unfitStock(plain)
}

/** The prompt while a find lies there (ground.ts puts "pick up the …" in front of the def's name). */
export const cacheBlurb = (c: Cache) => VARIANTS[c.variant].blurb

/** A find was taken while you already carried its base gun: ground.ts swaps the def in place, so the
 *  gun you had is left lying where the find was (an exchange, nothing lost). */
export function leaveBehind(carriedBefore: boolean, before: GunDef | null, after: GunDef): boolean {
  return carriedBefore && !!before && before !== after
}
