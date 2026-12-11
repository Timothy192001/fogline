// Weapon mods (plan Step 44): plain rules, tested. Bought at the mod shelf by the Armourer's Bench in Hold the Line
// (the Workshop, Step 66, adds making them in Last Stand). Each fits some guns, once per gun; they stack with each
// other and with the bench's upgrade, and stay on the gun until it leaves your hands for good.

import type { GunDef, GunId } from './guns.ts'
import { DUGOUT } from './dugout.ts'

export type ModId = 'lug' | 'scope' | 'mag' | 'sling' | 'cap'

export interface ModDef {
  id: ModId
  name: string
  price: number
  /** Guns it fits. */
  fits: readonly GunId[]
  /** The change to the gun. */
  apply: (d: GunDef) => GunDef
}

/** Tim: names, prices, which guns each fits and what it does. */
export const MODS: Record<ModId, ModDef> = {
  // a bayonet can be fixed (the rifles have one already)
  lug: { id: 'lug', name: 'Bayonet lug', price: 400, fits: ['shotgun', 'smg'], apply: (d) => ({ ...d, lug: true }) },
  // a short side-mounted telescope: a closer, steadier aim (the scoped rifle has its own)
  scope: { id: 'scope', name: 'Short scope', price: 1200, fits: ['rifle', 'smg'], apply: (d) => ({ ...d, adsFov: Math.round(d.adsFov * 0.7), adsSpread: d.adsSpread * 0.5 }) },
  // a longer magazine or a deeper drum: half as many rounds again, more spare
  mag: { id: 'mag', name: 'Larger magazine', price: 1000, fits: ['semi', 'smg', 'mg', 'coil'], apply: (d) => ({ ...d, mag: Math.round(d.mag * 1.5), spare: Math.round(d.spare * 1.25) }) },
  // a carrying strap: the gun comes up from your back faster (the rifles are slung already)
  sling: { id: 'sling', name: 'Sling', price: 500, fits: ['pistol', 'semi', 'shotgun', 'smg', 'mg', 'flamer', 'coil'], apply: (d) => ({ ...d, swap: (d.swap ?? 1) * 0.55 }) },
  // a muzzle cap: less flash and a quieter report, so zombies hear it from less far (Step 47)
  cap: { id: 'cap', name: 'Muzzle cap', price: 800, fits: ['rifle', 'pistol', 'semi', 'smg', 'scoped', 'mg', 'shotgun'], apply: (d) => ({ ...d, flashMul: (d.flashMul ?? 1) * 0.3, noiseMul: (d.noiseMul ?? 1) * 0.6, fx: { ...d.fx, volume: d.fx.volume * 0.7 } }) },
}

export const MOD_ORDER: ModId[] = ['lug', 'scope', 'mag', 'sling', 'cap']

/** Can `mod` go on `def` (it fits that gun and isn't on it yet)? */
export function canFit(def: GunDef, mod: ModId): boolean {
  return MODS[mod].fits.includes(def.id) && !(def.mods ?? []).includes(mod)
}

/** The gun with `mods` fitted (in a fixed order, each once, those that fit), made from `def` (never changed). */
export function applyMods(def: GunDef, mods: readonly ModId[]): GunDef {
  let d: GunDef = { ...def, mods: [] }
  for (const m of MOD_ORDER) {
    if (!mods.includes(m) || !MODS[m].fits.includes(def.id)) continue
    d = MODS[m].apply(d)
    d = { ...d, mods: [...(d.mods ?? []), m] }
  }
  return d
}

/** The mod shelf on the HQ dugout's back wall, right of the bench: x of each mod's place (in MOD_ORDER), its z and height above the floor. */
export const SHELF = {
  xs: [-15.45, -15.15, -14.85, -14.55, -14.25],
  z: DUGOUT.room.z1 - 0.12,
  y: 1.3,
}
