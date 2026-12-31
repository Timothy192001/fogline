// The two period additions as variants of guns the trench game already has. A new GunId would have to
// be added to every Record<GunId, ...> in the game (the view model's holds, the Armourer's lines, racks,
// pickups, the models), so each addition rides on an existing id, its model, its animations and its
// ammunition family, with its own numbers:
//  - the cavalry carbine is the service rifle shortened: same rifle rounds and stripper clips, five in
//    the box, a handier swing, a harder kick and a much bigger flash and bang from the short barrel.
//  - the long officer's pistol is the self-loading pistol with a long fixed barrel and a tangent sight:
//    pistol rounds, an eight-round box, a reach to 120 m. Its wooden shoulder stock (the holster stock)
//    clips onto the back of the grip: two hands, the stock in the shoulder, half the spread.
// Plain data (no three), so node tests it. What a variant is comes from its report (`sound`): the
// Armourer's upgrade and the weapon mods both copy the def and keep it.
import { GUNS, type GunDef, type GunId } from '../../rules/guns.ts'

export type VariantKey = 'carbine' | 'officer' | 'officerStocked'

/** The report names (period sounds, sounds.ts). combat.ts plays `def.sound` for every player shot. */
export const REPORT = { carbine: 'period_carbine', officer: 'period_officer' } as const

export interface Variant {
  key: VariantKey
  base: GunId
  /** What the period addition changes on its base gun. */
  over: Partial<GunDef>
  /** One line for the pickup prompt and the README. */
  blurb: string
}

export const VARIANTS: Record<VariantKey, Variant> = {
  carbine: {
    key: 'carbine', base: 'rifle',
    blurb: 'a short cavalry carbine: five rounds, quick to the shoulder, loud and bright',
    over: {
      name: 'Cavalry carbine', mag: 5, spare: 40, interval: 0.95,
      // a lighter, lower-velocity round from the short barrel: a little less punch and reach
      damage: { head: 999, torso: 100, limb: 64 }, hipSpread: 1.8, adsSpread: 0.12, kick: 0.065, adsFov: 44,
      reload: 2.1, range: 170, falloff: { start: 120, end: 200, min: 0.85 }, pen: 1, moveSpread: 0.6,
      // quicker to swap to and carry, and much more blast (unburnt powder leaves the short barrel)
      swap: 0.8, flashMul: 1.45, noise: [130, 0.95],
      fx: { volume: 1, shake: 0.15, flash: 70, smoke: 1.15, goreRange: Infinity },
      sound: REPORT.carbine, price: 750,
    },
  },
  officer: {
    key: 'officer', base: 'semi',
    blurb: "a long-barrelled officer's pistol with a tangent sight; its wooden shoulder stock hangs in the HQ dugout",
    over: {
      name: "Long officer's pistol", mag: 8, spare: 40, interval: 0.24,
      damage: { head: 999, torso: 56, limb: 36 }, hipSpread: 1.7, adsSpread: 0.25, kick: 0.04, adsFov: 52,
      reload: 1.8, range: 120, falloff: { start: 45, end: 110, min: 0.75 }, moveSpread: 0.7, noise: [75, 0.6],
      fx: { volume: 0.78, shake: 0.05, flash: 26, smoke: 0.55, goreRange: 0 },
      sound: REPORT.officer, price: 900,
    },
  },
  officerStocked: {
    key: 'officerStocked', base: 'semi',
    blurb: "the long officer's pistol with its wooden shoulder stock clipped on",
    over: {},
  },
}

/** The shoulder stock: what clipping it on does to the pistol, as shares of what it was. */
export const STOCK = {
  suffix: ' (stocked)',
  hipSpread: 0.75,
  adsSpread: 0.5,
  kick: 0.55,
  moveSpread: 1.15,
  /** Narrower view on the sights: the eye is on the stock, further from the sight. */
  adsFov: -6,
  range: 1.2,
  /** Slower to bring up, a touch slower to carry. */
  swap: 1.3,
  mobility: 0.97,
}

const BASE_OFFICER = { ...GUNS.semi, ...VARIANTS.officer.over } as GunDef

/** The stocked numbers of an officer's pistol def (it may be upgraded or renamed: the shares apply to it). */
export function fitStock(def: GunDef): GunDef {
  if (def.hold === 'two') return def
  const fitted: GunDef = {
    ...def,
    name: def.name + STOCK.suffix,
    hold: 'two',
    hipSpread: def.hipSpread * STOCK.hipSpread,
    adsSpread: def.adsSpread * STOCK.adsSpread,
    kick: def.kick * STOCK.kick,
    moveSpread: def.moveSpread * STOCK.moveSpread,
    adsFov: def.adsFov + STOCK.adsFov,
    range: Math.round(def.range * STOCK.range),
    falloff: { ...def.falloff, start: Math.round(def.falloff.start * STOCK.range), end: Math.round(def.falloff.end * STOCK.range) },
    swap: (def.swap ?? 1) * STOCK.swap,
    mobility: def.mobility * STOCK.mobility,
  }
  unstocked.set(fitted, def)
  return fitted
}

/** The same pistol with its stock taken off again (the def it was fitted to, when it is known). */
export function unfitStock(def: GunDef): GunDef {
  if (def.hold !== 'two') return def
  const was = unstocked.get(def)
  if (was) return was
  // a def that came back another way (a copy): undo the shares
  return {
    ...def,
    name: def.name.endsWith(STOCK.suffix) ? def.name.slice(0, -STOCK.suffix.length) : def.name,
    hold: 'one',
    hipSpread: def.hipSpread / STOCK.hipSpread,
    adsSpread: def.adsSpread / STOCK.adsSpread,
    kick: def.kick / STOCK.kick,
    moveSpread: def.moveSpread / STOCK.moveSpread,
    adsFov: def.adsFov - STOCK.adsFov,
    range: Math.round(def.range / STOCK.range),
    falloff: { ...def.falloff, start: Math.round(def.falloff.start / STOCK.range), end: Math.round(def.falloff.end / STOCK.range) },
    swap: (def.swap ?? 1) / STOCK.swap,
    mobility: def.mobility / STOCK.mobility,
  }
}
const unstocked = new WeakMap<GunDef, GunDef>()

/** The full def of a variant, fresh (each call is a new object: a pickup carries its own). */
export function variantDef(key: VariantKey): GunDef {
  if (key === 'officerStocked') return fitStock(variantDef('officer'))
  const v = VARIANTS[key]
  return { ...GUNS[v.base], ...v.over, id: v.base } as GunDef
}

/** Which period addition a def is, or null for the gun as standard. */
export function variantOf(def: Pick<GunDef, 'sound' | 'hold'> | null | undefined): VariantKey | null {
  if (!def) return null
  if (def.sound === REPORT.carbine) return 'carbine'
  if (def.sound === REPORT.officer) return def.hold === 'two' ? 'officerStocked' : 'officer'
  return null
}

/** The look a variant wants on its base model (the stocked pistol is the officer's look plus the stock). */
export const lookOf = (key: VariantKey | null): { carbine: boolean; officer: boolean; stock: boolean } => ({
  carbine: key === 'carbine',
  officer: key === 'officer' || key === 'officerStocked',
  stock: key === 'officerStocked',
})

/** The officer's pistol as issued (for the tests and the README's table). */
export const OFFICER_DEF: GunDef = BASE_OFFICER
