// Genre C14 (pure): Holdfast's modern weapons. Every gun is a Fogline gun's numbers (rules/guns.ts) with the modern
// differences on top, so it fires, reloads, jams and wears through the same code; melee rides on Fogline's MELEE,
// thrown things on GRENADES. Original names; numbers are ours.
import { GUNS, type GunDef, type GunId } from '../../game/rules/guns.ts'
import { MELEE, type MeleeDef, type MeleeId } from '../../game/rules/melee.ts'
import { GRENADES, type GrenadeDef } from '../../game/rules/grenades.ts'

export type ModernGunId = 'pistol' | 'revolver' | 'pump' | 'lever' | 'hunting' | 'carbine' | 'smg' | 'nailgun' | 'battle' | 'lmg' | 'flamer'
export type ModernMeleeId = 'crowbar' | 'machete' | 'axe' | 'nailbat'
export type ModernThrownId = 'pipebomb' | 'molotov' | 'lure'

/** Tim: modern guns. base = the Fogline gun whose logic it uses; the rest overrides its numbers. */
export const MODERN_GUNS: Record<ModernGunId, { base: GunId; over: Partial<GunDef> }> = {
  pistol: { base: 'semi', over: { name: 'Pistol', mag: 15, spare: 60, interval: 0.17, reload: 1.5, noise: [60, 0.5] } },
  revolver: { base: 'pistol', over: { name: 'Revolver', mag: 6, spare: 36, damage: { head: 999, torso: 75, limb: 45 } } },
  pump: { base: 'shotgun', over: { name: 'Pump shotgun', mag: 6, spare: 30, interval: 0.8 } },
  lever: { base: 'rifle', over: { name: 'Lever rifle', mag: 10, spare: 50, interval: 0.6, reload: 0.45, feed: 'tube', damage: { head: 999, torso: 95, limb: 60 } } },
  hunting: { base: 'scoped', over: { name: 'Hunting rifle', mag: 5, spare: 30 } },
  carbine: { base: 'mg', over: { name: 'Semi-auto carbine', mag: 30, spare: 120, interval: 0.14, auto: false, reload: 2.4, feed: 'box', ammo: 'rifle', mobility: 1, damage: { head: 999, torso: 65, limb: 42 }, noise: [120, 0.85] } },
  smg: { base: 'smg', over: { name: 'Compact SMG', mag: 25, spare: 125, interval: 0.07 } },
  nailgun: { base: 'semi', over: { name: 'Nail gun', mag: 20, spare: 60, interval: 0.3, range: 25, damage: { head: 160, torso: 40, limb: 30 }, noise: [12, 0.15], falloff: { start: 8, end: 25, min: 0.4 }, fx: { volume: 0.25, shake: 0.02, flash: 0, smoke: 0, goreRange: 0 } } },
  // The heavy guns (start-on-a-later-day and the military drops, ARMS_BY_DAY in campaign.ts). pen: how many bodies a
  // round goes through (high calibre); the flamethrower burns everything in its cone (game/rules/flame.ts).
  battle: { base: 'rifle', over: { name: 'Battle rifle', mag: 20, spare: 120, interval: 0.1, auto: true, reload: 2.4, feed: 'box', hipSpread: 2.4, adsSpread: 0.5, kick: 0.03, damage: { head: 999, torso: 150, limb: 95 }, pen: 3, noise: [150, 1] } },
  lmg: { base: 'mg', over: { name: 'Belt-fed MG', mag: 150, spare: 450, interval: 0.07, reload: 4.2, feed: 'box', ammo: 'rifle', damage: { head: 999, torso: 120, limb: 80 }, pen: 2, mobility: 0.85, noise: [160, 1] } },
  flamer: { base: 'flamer', over: { name: 'Flamethrower', mag: 150, spare: 300 } },
}

/** Tim: modern melee, on Fogline's swings. nailbat = a combo weapon (bat + nails at a bench). */
export const MODERN_MELEE: Record<ModernMeleeId, { base: MeleeId; over: Partial<MeleeDef> }> = {
  crowbar: { base: 'spade', over: { name: 'Crowbar' } },
  machete: { base: 'bayonet', over: { name: 'Machete', reach: 2.0, cone: 50, damage: { head: 200, torso: 110, limb: 95 } } },
  axe: { base: 'club', over: { name: 'Fire axe', hits: 1, damage: { head: 260, torso: 140, limb: 120 } } },
  nailbat: { base: 'club', over: { name: 'Nail bat', damage: { head: 210, torso: 125, limb: 95 } } },
}

/** Tim: thrown things. pipebomb is a frag; molotov burns an area; lure rings and draws the dead. */
export const MODERN_THROWN = {
  pipebomb: { name: 'Pipe bomb', grenade: { ...GRENADES.kinds.frag, name: 'Pipe bomb', fuse: 3.5, damage: 240 } as GrenadeDef },
  molotov: { name: 'Molotov', fireRadius: 3.5, fireSec: 8, burnPerSec: 30, speed: 13 },
  lure: { name: 'Noise lure', radius: 35, seconds: 12, speed: 12 },
}

/** The full gun def for a modern gun (Fogline numbers + the modern overrides). */
export function modernGun(id: ModernGunId): GunDef { const m = MODERN_GUNS[id]; return { ...GUNS[m.base], ...m.over } }
export function modernMelee(id: ModernMeleeId): MeleeDef { const m = MODERN_MELEE[id]; return { ...MELEE[m.base], ...m.over } }

/** Does a lure at `lure` pull a zombie at `z`, `t` s after it landed? */
export function lurePulls(lure: { x: number; z: number }, z: { x: number; z: number }, t: number): boolean {
  return t >= 0 && t <= MODERN_THROWN.lure.seconds && Math.hypot(z.x - lure.x, z.z - lure.z) <= MODERN_THROWN.lure.radius
}
/** Molotov fire damage per second at `d` m from where it broke, while it burns. */
export function molotovBurn(d: number, t: number): number {
  const m = MODERN_THROWN.molotov
  return t >= 0 && t <= m.fireSec && d <= m.fireRadius ? m.burnPerSec : 0
}
