// Genre C14 (pure): what you carry in Holdfast. The guns you own (start: the pistol; scavenged rifles and shotguns,
// research's Firearms, the Workshop's nail gun), their condition (Fogline's wear and jams), your melee weapon,
// the thrown things (pipe bombs, molotovs, noise lures) made at the Workshop, and knives (they save you from a
// Listener). Plain code (plan rule R6).
import { MODERN_THROWN, type ModernGunId, type ModernMeleeId, type ModernThrownId, MODERN_GUNS } from './arms.ts'
import { wearShot, jamChance } from '../../game/rules/workshop.ts'
import { SPECIAL } from './specials.ts'

export interface Kit {
  guns: ModernGunId[]
  /** Condition of each gun you own, 1 = new. */
  cond: Partial<Record<ModernGunId, number>>
  melee: ModernMeleeId
  thrown: Record<ModernThrownId, number>
  knives: number
}

/** Tim: crafting at a finished Workshop (materials and fuel from the colony's stock; a melee weapon replaces the one
 *  you carry), and what a scavenged
 *  weapon becomes. */
export const CRAFT: Record<ModernThrownId | 'nailgun' | 'knife' | 'nailbat' | 'machete' | 'axe' | 'ammo', { materials: number; fuel?: number; makes: number }> = {
  pipebomb: { materials: 3, fuel: 1, makes: 1 },
  molotov: { materials: 1, fuel: 1, makes: 2 },
  lure: { materials: 2, makes: 1 },
  knife: { materials: 2, makes: 1 },
  nailbat: { materials: 3, makes: 1 },
  machete: { materials: 4, makes: 1 },
  axe: { materials: 6, makes: 1 },
  /** C16: only with the Warden's Armoury (one unit of the colony's ammo). */
  ammo: { materials: 2, fuel: 0, makes: 1 },
  nailgun: { materials: 8, fuel: 1, makes: 1 },
}
export const CRAFT_ORDER = ['ammo', 'pipebomb', 'molotov', 'lure', 'knife', 'nailbat', 'machete', 'axe', 'nailgun'] as const
export type CraftId = (typeof CRAFT_ORDER)[number]
export const LOOT_GUNS: Record<'rifle' | 'shotgun', ModernGunId[]> = { rifle: ['lever', 'hunting'], shotgun: ['pump', 'revolver'] }
export const MAX_THROWN = 4

export const newKit = (): Kit => ({ guns: ['pistol'], cond: { pistol: 1 }, melee: 'crowbar', thrown: { pipebomb: 0, molotov: 0, lure: 1 }, knives: SPECIAL.knives })

export function giveGun(k: Kit, id: ModernGunId): boolean {
  if (k.guns.includes(id)) return false
  k.guns.push(id); k.cond[id] = 1
  return true
}

/** A rifle or shotgun found while scavenging: the first of its kind you don't have (else nothing new). */
export function lootGun(k: Kit, what: 'rifle' | 'shotgun'): ModernGunId | null {
  const id = LOOT_GUNS[what].find((g) => !k.guns.includes(g))
  return id && giveGun(k, id) ? id : null
}

/** Research done: Firearms gives the carbine and SMG. */
export function researchGuns(k: Kit, done: readonly string[]): ModernGunId[] {
  return done.includes('firearms') ? (['carbine', 'smg'] as ModernGunId[]).filter((g) => giveGun(k, g)) : []
}

/** The next gun you own after `cur` (the swap button). */
export function nextGun(k: Kit, cur: ModernGunId): ModernGunId {
  const i = k.guns.indexOf(cur)
  return k.guns[(i + 1) % k.guns.length] ?? 'pistol'
}

/** The next thrown thing you have, starting from `cur` (it stays if you have it). */
export function pickThrown(k: Kit, cur: ModernThrownId, step = false): ModernThrownId {
  const ids = Object.keys(MODERN_THROWN) as ModernThrownId[]
  const s = ids.indexOf(cur)
  for (let i = step ? 1 : 0; i <= ids.length; i++) { const id = ids[(s + i) % ids.length]; if (k.thrown[id] > 0) return id }
  return cur
}

/** One shot wears the gun; returns true if it jammed (r: a random 0..1). */
export function fireWear(k: Kit, gun: ModernGunId, r: number): boolean {
  const c = k.cond[gun] ?? 1
  k.cond[gun] = wearShot(c, MODERN_GUNS[gun].base)
  return r < jamChance(c)
}

/** What can be made now from `stock` (the craft order, skipping what you can't afford or carry no more of). */
export function canCraft(k: Kit, id: CraftId, stock: { materials: number; fuel: number }, o: { armoury?: boolean } = {}): boolean {
  const c = CRAFT[id]
  if (stock.materials < c.materials || stock.fuel < (c.fuel ?? 0)) return false
  if (id === 'ammo') return !!o.armoury
  if (id === 'nailgun') return !k.guns.includes('nailgun')
  if (id === 'nailbat' || id === 'machete' || id === 'axe') return k.melee !== id
  if (id === 'knife') return k.knives < 3
  return k.thrown[id] < MAX_THROWN
}

export function craft(k: Kit, id: CraftId, stock: { materials: number; fuel: number; ammo?: number }, o: { armoury?: boolean } = {}): boolean {
  if (!canCraft(k, id, stock, o)) return false
  const c = CRAFT[id]
  stock.materials -= c.materials; stock.fuel -= c.fuel ?? 0
  if (id === 'ammo') stock.ammo = (stock.ammo ?? 0) + c.makes
  else if (id === 'nailgun') giveGun(k, 'nailgun')
  else if (id === 'nailbat' || id === 'machete' || id === 'axe') k.melee = id
  else if (id === 'knife') k.knives++
  else k.thrown[id] = Math.min(MAX_THROWN, k.thrown[id] + c.makes)
  return true
}

/** The first thing in the craft order you could make (for the Workshop's USE prompt). */
export function nextCraft(k: Kit, stock: { materials: number; fuel: number }, after: CraftId | null = null, o: { armoury?: boolean } = {}): CraftId | null {
  const s = after ? CRAFT_ORDER.indexOf(after) + 1 : 0
  for (let i = 0; i < CRAFT_ORDER.length; i++) { const id = CRAFT_ORDER[(s + i) % CRAFT_ORDER.length]; if (canCraft(k, id, stock, o)) return id }
  return null
}

// ---- thrown things in flight -------------------------------------------------------------------------------

export interface Flying { id: ModernThrownId; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; landed: boolean }

/** Throw from (x, y, z) along a unit direction, lobbed up a little. */
export function launch(id: ModernThrownId, o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }): Flying {
  const sp = id === 'pipebomb' ? MODERN_THROWN.pipebomb.grenade.speed : MODERN_THROWN[id].speed
  return { id, x: o.x, y: o.y, z: o.z, vx: d.x * sp, vy: d.y * sp + sp * 0.25, vz: d.z * sp, t: 0, landed: false }
}

/** It flies, falls and stops on the ground (molotovs and lures land on the first touch, pipe bombs roll a little).
 *  Returns 'land' on the frame it lands, 'bang' when a pipe bomb's fuse runs out. */
export function fly(f: Flying, dt: number, ground = 0): 'land' | 'bang' | null {
  f.t += dt
  let ev: 'land' | 'bang' | null = null
  if (!f.landed) {
    f.vy -= 9.8 * dt
    f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt
    if (f.y <= ground + 0.05) {
      f.y = ground + 0.05
      if (f.id === 'pipebomb' && Math.abs(f.vy) > 2) { f.vy = -f.vy * 0.3; f.vx *= 0.5; f.vz *= 0.5 }
      else { f.landed = true; f.vx = f.vy = f.vz = 0; ev = 'land' }
    }
  }
  if (f.id === 'pipebomb' && f.t >= MODERN_THROWN.pipebomb.grenade.fuse) ev = 'bang'
  return ev
}

/** Pipe bomb damage at `d` m (all of it within kill, falling to nothing at radius). */
export function blast(d: number): number {
  const g = MODERN_THROWN.pipebomb.grenade
  if (d <= g.kill) return g.damage
  if (d >= g.radius) return 0
  return g.damage * (1 - (d - g.kill) / (g.radius - g.kill))
}

/** A kit from a save (anything unknown dropped; missing parts as new). */
export function loadKit(raw: unknown): Kit {
  const k = newKit()
  if (!raw || typeof raw !== 'object') return k
  const o = raw as Partial<Kit>
  const guns = Object.keys(MODERN_GUNS) as ModernGunId[]
  if (Array.isArray(o.guns)) k.guns = ['pistol', ...o.guns.filter((g): g is ModernGunId => guns.includes(g) && g !== 'pistol')]
  for (const g of k.guns) { const c = o.cond?.[g]; k.cond[g] = typeof c === 'number' && isFinite(c) ? Math.max(0, Math.min(1, c)) : 1 }
  if (o.melee && ['crowbar', 'machete', 'axe', 'nailbat'].includes(o.melee)) k.melee = o.melee
  for (const id of Object.keys(k.thrown) as ModernThrownId[]) { const n = o.thrown?.[id]; if (typeof n === 'number' && isFinite(n)) k.thrown[id] = Math.max(0, Math.min(MAX_THROWN, Math.floor(n))) }
  if (typeof o.knives === 'number' && isFinite(o.knives)) k.knives = Math.max(0, Math.min(3, Math.floor(o.knives)))
  return k
}
