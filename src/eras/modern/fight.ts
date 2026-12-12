// Genre C11 (pure): your fighting in Holdfast. The gun's magazine, reload and rate of fire (Fogline's gun numbers
// through arms.ts), shot damage with distance falloff, melee timing, and your health. Rounds come out of the colony's
// ammo stock (one unit of ammo = FIGHT.roundsPerAmmo rounds). Plain code (plan rule R6).
import type { GunDef } from '../../game/rules/guns.ts'
import type { MeleeDef } from '../../game/rules/melee.ts'
import { PLAYER_HP, type DeadPart } from './deadsim.ts'

/** Tim: rounds per unit of the colony's ammo; how far a shot carries; your start gun and melee weapon. */
export const FIGHT = { roundsPerAmmo: 15, /* G4 balance (was 10) */ maxRange: 90, startGun: 'pistol', startMelee: 'crowbar' }

export interface Gunner {
  mag: number
  /** Rounds drawn from stock but not yet in the gun (a partial unit of ammo). */
  loose: number
  cool: number
  reloadT: number
  meleeT: number
  /** The swing's blow is waiting to land (windup). */
  blowAt: number
}

export const newGunner = (def: GunDef): Gunner => ({ mag: def.mag, loose: 0, cool: 0, reloadT: 0, meleeT: 0, blowAt: -1 })

/** Rounds you could load: loose rounds plus the colony's ammo. */
export const roundsLeft = (g: Gunner, ammoStock: number): number => g.loose + Math.floor(ammoStock) * FIGHT.roundsPerAmmo

export interface FireResult { shot: boolean; empty: boolean }

/** One frame of the trigger. `held`/`pressed` from Input; auto guns fire while held. */
export function trigger(g: Gunner, def: GunDef, held: boolean, pressed: boolean): FireResult {
  if (g.reloadT > 0 || g.meleeT > 0 || g.cool > 0) return { shot: false, empty: false }
  if (!(pressed || (def.auto && held))) return { shot: false, empty: false }
  if (g.mag <= 0) return { shot: false, empty: true }
  g.mag--
  g.cool = def.interval
  return { shot: true, empty: false }
}

/** Start a reload if it would add rounds. Returns false when there is nothing to load. */
export function startReload(g: Gunner, def: GunDef, ammoStock: number): boolean {
  if (g.reloadT > 0 || g.mag >= def.mag || roundsLeft(g, ammoStock) <= 0) return false
  g.reloadT = def.reload
  return true
}

/** Time passes. When a reload finishes, rounds go in (drawing whole units from `stock.ammo`). */
export function tickGunner(g: Gunner, def: GunDef, dt: number, stock: { ammo: number }): 'loaded' | null {
  g.cool = Math.max(0, g.cool - dt)
  g.meleeT = Math.max(0, g.meleeT - dt)
  if (g.reloadT <= 0) return null
  g.reloadT -= dt
  if (g.reloadT > 0) return null
  g.reloadT = 0
  let need = def.mag - g.mag
  while (need > g.loose && stock.ammo >= 1) { stock.ammo = Math.round((stock.ammo - 1) * 100) / 100; g.loose += FIGHT.roundsPerAmmo }
  const put = Math.min(need, g.loose)
  g.mag += put; g.loose -= put; need -= put
  return 'loaded'
}

/** Damage of one shot (or pellet) on `part` at `dist` m. */
export function shotDamage(def: GunDef, part: DeadPart, dist: number): number {
  const base = part === 'head' ? def.damage.head : part === 'limb' ? def.damage.limb : def.damage.torso
  const f = def.falloff
  if (!f || dist <= f.start) return base
  const k = Math.min(1, (dist - f.start) / Math.max(1, f.end - f.start))
  return base * (1 - k * (1 - f.min))
}

/** Start a melee swing (if free). The blow lands `windup` s later. */
export function swing(g: Gunner, m: MeleeDef): boolean {
  if (g.meleeT > 0 || g.reloadT > 0) return false
  g.meleeT = m.windup + m.recover
  g.blowAt = m.windup
  return true
}

/** Does the waiting blow land this frame? */
export function blowLands(g: Gunner, dt: number): boolean {
  if (g.blowAt < 0) return false
  g.blowAt -= dt
  if (g.blowAt > 0) return false
  g.blowAt = -1
  return true
}

export interface Health { hp: number; since: number }
export const newHealth = (): Health => ({ hp: PLAYER_HP.max, since: 99 })

/** Hits and regeneration. Returns true when you go down. */
export function stepHealth(h: Health, dt: number, damage: number): boolean {
  if (damage > 0) { h.hp -= damage; h.since = 0 }
  else { h.since += dt; if (h.since >= PLAYER_HP.regenAfter) h.hp = Math.min(PLAYER_HP.max, h.hp + PLAYER_HP.regenPerSec * dt) }
  if (h.hp <= 0) { h.hp = 0; return true }
  return false
}
