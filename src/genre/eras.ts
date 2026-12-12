// Genre plan Step A3: one table per era ("era packs"): weapons, wall buys, the box, perks, the upgrade, the dead.
// The ww1 pack is BUILT FROM Fogline's own tables (GUNS, RACKS, CRATE, TONICS, ARMOURER, ZOMBIES) so it can never
// drift; eras.test.ts checks every number. Plain code: no three, no page (plan rule R6).
import { GUNS, type GunId } from '../game/rules/guns.ts'
import { RACKS } from '../game/rules/racks.ts'
import { CRATE } from '../game/rules/crate.ts'
import { TONICS, type TonicId, type TonicEffects } from '../game/rules/tonics.ts'
import { ARMOURER } from '../game/rules/armourer.ts'
import { ZOMBIES } from '../game/rules/zombies.ts'
import { modernGun, MODERN_GUNS, MODERN_THROWN, type ModernGunId, type ModernThrownId } from '../eras/modern/arms.ts'
import { MAX_THROWN } from '../eras/modern/kit.ts'

export type EraId = 'medieval' | 'ww1' | 'ww2' | 'modern'

/** The step that fills in a placeholder (the tests allow placeholders only until then). */
export type Todo = 'C14' | 'E5' | 'E6' | 'E9'

export interface EraWeapon {
  id: string
  name: string
  kind: 'gun' | 'melee' | 'thrown' | 'tool'
  /** Rounds when full and spare carried (0 for melee). */
  mag: number
  spare: number
  /** Fogline gun whose handling and damage it borrows until its own numbers exist. */
  like?: GunId
  /** Where it comes from when not a wall buy: the box only, crafting, research, or what you start with. */
  from?: 'start' | 'box' | 'craft' | 'research'
  todo?: Todo
}
export interface EraKind { id: string; name: string; logic: 'shambler' | 'runner' | 'crawler'; hp: number; todo?: Todo }
export interface EraSpecial { id: string; name: string; logic: string; todo?: Todo }
export interface EraPerk { id: string; name: string; cost: number; effect: keyof TonicEffects | string; todo?: Todo }

export interface EraPack {
  id: EraId
  year: string
  currencyName: string
  weapons: EraWeapon[]
  wallBuys: { weapon: string; cost: number; todo?: Todo }[]
  boxPool: { weapon: string; weight: number; todo?: Todo }[]
  perks: EraPerk[]
  upgradeName: string
  upgradeCost: number
  /** Upgrading an upgraded gun again; null where the era has no second upgrade (Fogline's bench is once per gun). */
  reupgradeCost: number | null
  zombieKinds: EraKind[]
  specials: EraSpecial[]
  boss: string
  palette: { fog: string; key: string; fill: string }
  /** Medieval only: its numbers are Blighthold's own tables, read-only, wired in Step E9. */
  ref?: string
}

/** Tim: Pay for the new eras (CoD-derived, scaled like Fogline's). Fogline WW1 keeps its own PAY table (rules/pay.ts). */
export const ERA_PAY = {
  hit: 10, kill: 60, limbKill: 50, headKill: 100, meleeKill: 130,
  /** Repairs: per piece, capped each round at capStart + capPerRound x (round - 1), never above capMax. */
  repair: 10, repairCapStart: 40, repairCapPerRound: 50, repairCapMax: 490,
  box: 950, upgrade: 5000, reupgrade: 2000,
  perkMin: 1500, perkMax: 4000,
  /** Doors cost doorMin nearest the start up to doorMax furthest, in steps of 50. */
  doorMin: 750, doorMax: 1500,
  /** Going down costs this share of your Pay. */
  downedShare: 0.05,
}

/** The most repair Pay round `round` (1-based) can give. */
export function repairCap(round: number): number {
  return Math.min(ERA_PAY.repairCapMax, ERA_PAY.repairCapStart + ERA_PAY.repairCapPerRound * Math.max(0, Math.floor(round) - 1))
}
/** A door's price; `far`: 0 at the start .. 1 the furthest door. */
export function doorCost(far: number): number {
  const t = Math.min(1, Math.max(0, far))
  return Math.round((ERA_PAY.doorMin + (ERA_PAY.doorMax - ERA_PAY.doorMin) * t) / 50) * 50
}
/** Pay lost when you go down with `pay` in the wallet. */
export function downedLoss(pay: number): number { return Math.floor(Math.max(0, pay) * ERA_PAY.downedShare) }

// ---- WW1: Fogline, from its own tables -------------------------------------------------------------------------

/** Which TonicEffects field each Fogline tonic moves. */
const TONIC_EFFECT: Record<TonicId, keyof TonicEffects> = {
  iron: 'hurtMul', quick: 'reloadMul', second: 'selfRevive', legs: 'drainMul', mule: 'carry', steady: 'swayMul',
}
const weaponOf = (id: GunId): EraWeapon => ({ id, name: GUNS[id].name, kind: 'gun', mag: GUNS[id].mag, spare: GUNS[id].spare, like: id })

export const WW1: EraPack = {
  id: 'ww1', year: '1917', currencyName: 'Pay',
  weapons: (Object.keys(GUNS) as GunId[]).map(weaponOf),
  wallBuys: RACKS.spots.map((s) => ({ weapon: s.gun, cost: RACKS.price[s.gun] })),
  boxPool: CRATE.table.map((e) => ({ weapon: e.gun, weight: e.w })),
  perks: (Object.keys(TONICS.list) as TonicId[]).map((id) => ({ id, name: TONICS.list[id].name, cost: TONICS.list[id].cost, effect: TONIC_EFFECT[id] })),
  upgradeName: "Armourer's Bench", upgradeCost: ARMOURER.cost, reupgradeCost: null,
  zombieKinds: [
    { id: 'shambler', name: 'Shambler', logic: 'shambler', hp: ZOMBIES.hp.shambler },
    { id: 'runner', name: 'Runner', logic: 'runner', hp: ZOMBIES.hp.runner },
    { id: 'crawler', name: 'Crawler', logic: 'crawler', hp: ZOMBIES.hp.crawler },
  ],
  specials: [
    { id: 'howler', name: 'Howler', logic: 'howler' },
    { id: 'gasbag', name: 'Gasbag', logic: 'gasbag' },
    { id: 'stalker', name: 'Stalker', logic: 'stalker' },
    { id: 'brute', name: 'Brute', logic: 'tank' },
  ],
  boss: 'mudborn',
  palette: { fog: '#8c8f86', key: '#c8c2b0', fill: '#3a4048' },
}

// ---- WW2: Valmont Crossroads, 1944 (numbers in Steps E5 and E6) ------------------------------------------------

export const WW2: EraPack = {
  id: 'ww2', year: '1944', currencyName: 'Pay',
  weapons: [
    { id: 'battle', name: 'Battle rifle', kind: 'gun', mag: 8, spare: 64, like: 'rifle', todo: 'E5' },
    { id: 'bolt', name: 'Scoped bolt rifle', kind: 'gun', mag: 5, spare: 30, like: 'scoped', todo: 'E5' },
    { id: 'smg', name: 'Submachine gun', kind: 'gun', mag: 30, spare: 150, like: 'smg', todo: 'E5' },
    { id: 'auto', name: 'Automatic rifle', kind: 'gun', mag: 20, spare: 120, like: 'mg', todo: 'E5' },
    { id: 'pump', name: 'Pump shotgun', kind: 'gun', mag: 6, spare: 30, like: 'shotgun', todo: 'E5' },
    { id: 'pistol', name: 'Pistol', kind: 'gun', mag: 7, spare: 35, like: 'semi', from: 'start', todo: 'E5' },
    { id: 'grenade', name: 'Grenades', kind: 'thrown', mag: 4, spare: 0, todo: 'E5' },
    { id: 'rocket', name: 'Rocket tube', kind: 'gun', mag: 1, spare: 3, from: 'box', todo: 'E5' },
    { id: 'flamer', name: 'Flamethrower', kind: 'gun', mag: GUNS.flamer.mag, spare: GUNS.flamer.spare, like: 'flamer', from: 'box' },
    { id: 'knife', name: 'Trench knife', kind: 'melee', mag: 0, spare: 0, from: 'start' },
  ],
  wallBuys: [
    { weapon: 'battle', cost: 900 }, { weapon: 'bolt', cost: 1200 }, { weapon: 'smg', cost: 1400 },
    { weapon: 'pump', cost: 1500 }, { weapon: 'auto', cost: 1800 },
  ],
  boxPool: [
    { weapon: 'auto', weight: 24, todo: 'E5' }, { weapon: 'smg', weight: 22, todo: 'E5' }, { weapon: 'pump', weight: 22, todo: 'E5' },
    { weapon: 'bolt', weight: 14, todo: 'E5' }, { weapon: 'battle', weight: 14, todo: 'E5' },
    { weapon: 'flamer', weight: 5, todo: 'E5' }, { weapon: 'rocket', weight: 3, todo: 'E5' },
  ],
  perks: [
    { id: 'irongut', name: 'Iron Gut', cost: 2500, effect: 'hurtMul' },
    { id: 'fasthands', name: 'Fast Hands', cost: 3000, effect: 'reloadMul' },
    { id: 'secondchance', name: 'Second Chance', cost: 500, effect: 'selfRevive' },
    { id: 'marathon', name: 'Marathon', cost: 2000, effect: 'drainMul' },
  ],
  upgradeName: 'The Field Armoury', upgradeCost: ERA_PAY.upgrade, reupgradeCost: ERA_PAY.reupgrade,
  zombieKinds: [
    { id: 'shambler', name: 'Shambler', logic: 'shambler', hp: ZOMBIES.hp.shambler },
    { id: 'runner', name: 'Runner', logic: 'runner', hp: ZOMBIES.hp.runner },
    { id: 'crawler', name: 'Crawler', logic: 'crawler', hp: ZOMBIES.hp.crawler },
  ],
  specials: [
    { id: 'sapper', name: 'Sapper', logic: 'sapper', todo: 'E6' },
    { id: 'shieldbearer', name: 'Shieldbearer', logic: 'shieldbearer', todo: 'E6' },
    { id: 'armoured', name: 'Armoured', logic: 'tank' },
  ],
  boss: 'ironcolonel',
  palette: { fog: '#6f7480', key: '#e0a060', fill: '#283040' },
}

// ---- Modern: Holdfast, Ridgeway 2029 (numbers from src/eras/modern/, Step C14) ------------------------------------------------------

export const MODERN: EraPack = {
  id: 'modern', year: '2029', currencyName: 'Scrip',
  // guns: magazine and spare rounds straight from the modern gun table (src/eras/modern/arms.ts, Step C14)
  weapons: [
    ...(['pistol', 'revolver', 'pump', 'lever', 'hunting', 'carbine', 'smg'] as ModernGunId[]).map((id): EraWeapon => ({
      id, name: modernGun(id).name, kind: 'gun', mag: modernGun(id).mag, spare: modernGun(id).spare, like: MODERN_GUNS[id].base,
      ...(id === 'pistol' ? { from: 'start' as const } : id === 'carbine' || id === 'smg' ? { from: 'research' as const } : {}),
    })),
    { id: 'nailgun', name: modernGun('nailgun').name, kind: 'tool', mag: modernGun('nailgun').mag, spare: modernGun('nailgun').spare, like: MODERN_GUNS.nailgun.base, from: 'craft' },
    { id: 'crowbar', name: 'Crowbar', kind: 'melee', mag: 0, spare: 0, from: 'start' },
    { id: 'machete', name: 'Machete', kind: 'melee', mag: 0, spare: 0 },
    { id: 'axe', name: 'Fire axe', kind: 'melee', mag: 0, spare: 0 },
    { id: 'nailbat', name: 'Nail bat', kind: 'melee', mag: 0, spare: 0, from: 'craft' },
    ...(['pipebomb', 'molotov', 'lure'] as ModernThrownId[]).map((id): EraWeapon => ({ id, name: MODERN_THROWN[id].name, kind: 'thrown', mag: 1, spare: MAX_THROWN - 1, from: 'craft' })),
  ],
  wallBuys: [
    { weapon: 'revolver', cost: 500 }, { weapon: 'lever', cost: 800 },
    { weapon: 'pump', cost: 1200 }, { weapon: 'hunting', cost: 1500 },
  ],
  boxPool: [
    { weapon: 'carbine', weight: 20 }, { weapon: 'smg', weight: 22 }, { weapon: 'pump', weight: 22 },
    { weapon: 'hunting', weight: 14 }, { weapon: 'revolver', weight: 16 }, { weapon: 'nailgun', weight: 6 },
  ],
  perks: [
    { id: 'thickskin', name: 'Thick Skin', cost: 2500, effect: 'hurtMul' },
    { id: 'speedloader', name: 'Speedloader', cost: 3000, effect: 'reloadMul' },
    { id: 'adrenaline', name: 'Adrenaline Shot', cost: 1500, effect: 'selfRevive' },
    { id: 'runnershigh', name: "Runner's High", cost: 2000, effect: 'drainMul' },
  ],
  upgradeName: 'The Garage Bench', upgradeCost: ERA_PAY.upgrade, reupgradeCost: ERA_PAY.reupgrade,
  zombieKinds: [
    { id: 'walker', name: 'Walker', logic: 'shambler', hp: ZOMBIES.hp.shambler },
    { id: 'runner', name: 'Runner', logic: 'runner', hp: ZOMBIES.hp.runner },
    { id: 'crawler', name: 'Crawler', logic: 'crawler', hp: ZOMBIES.hp.crawler },
  ],
  specials: [
    { id: 'screecher', name: 'Screecher', logic: 'howler' },
    { id: 'bloater', name: 'Bloater', logic: 'gasbag' },
    { id: 'armoured', name: 'Armoured', logic: 'tank' },
    { id: 'listener', name: 'Listener', logic: 'listener' },
    { id: 'nightrunner', name: 'Nightrunner', logic: 'nightrunner' },
  ],
  boss: 'bulwark',
  palette: { fog: '#9aa0a6', key: '#f0e6d0', fill: '#2c3440' },
}

// ---- Medieval: Blighthold (names only; its numbers are Blighthold's own tables, read-only, from Step E9) ---------

export const MEDIEVAL: EraPack = {
  id: 'medieval', year: '1349', currencyName: 'Coin', ref: 'src/blight/ (read-only; wired in Step E9)',
  weapons: [], wallBuys: [], boxPool: [], perks: [],
  upgradeName: '', upgradeCost: 0, reupgradeCost: null,
  zombieKinds: [], specials: [], boss: '',
  palette: { fog: '#7a8078', key: '#e8a050', fill: '#2a2c30' },
}

export const ERAS: Record<EraId, EraPack> = { medieval: MEDIEVAL, ww1: WW1, ww2: WW2, modern: MODERN }

/** Where a placeholder may still stand (the Step that fills it); the tests fail once that Step is marked done. */
export function todos(pack: EraPack): Todo[] {
  const t = new Set<Todo>()
  for (const list of [pack.weapons, pack.wallBuys, pack.boxPool, pack.perks, pack.zombieKinds, pack.specials] as { todo?: Todo }[][]) for (const x of list) if (x.todo) t.add(x.todo)
  if (pack.ref) t.add('E9')
  return [...t]
}
