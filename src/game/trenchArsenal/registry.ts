// The period-gun registry. Each file in guns/ calls registerTrenchGun once when it loads: a base
// profile for a gun, or an override on top of one. index.ts loads the whole folder with
// import.meta.glob, so a later period-gun step adds its own file there and edits nothing else
// (not viewmodel.ts, not this file). No three at runtime (type imports only), so node tests it.
import type * as THREE from 'three'
import type { Quality } from '../../shared/arsenal/finish.ts'
import { ROLES, type Flash, type Role, type TrenchGunProfile, type Wear } from './profiles.ts'
import type { RecoilSpec } from './recoil.ts'

/** Handed to a gun file's decorate hook when the shared look first takes the gun over. */
export interface DecorateContext {
  id: string
  root: THREE.Group
  parts: Record<string, THREE.Object3D>
  quality: Quality
  /** The worn material now on that role (null when the gun has no part in it). */
  material(role: Role): THREE.MeshStandardMaterial | null
}

export interface TrenchGunEntry {
  id: string
  /** The gun's own file (one per gun). Overrides without a base leave the stock gun alone. */
  base?: boolean
  /** Applied in rising order; ties keep load order. Defaults: 0 for a base, 10 for an override. */
  priority?: number
  wear?: Partial<Record<Role, Partial<Wear> | null>>
  recoil?: Partial<RecoilSpec>
  flash?: Partial<Flash> | null
  worldBrass?: boolean
  reflect?: number
  /** Extra work on the view model's gun (a period part, a different finish). Return a clean-up, run
   *  when the shared look is put away (or fails) so the stock gun comes back as it was. */
  decorate?(ctx: DecorateContext): void | (() => void)
}

const rank = (e: TrenchGunEntry) => e.priority ?? (e.base ? 0 : 10)
const sorted = (list: readonly TrenchGunEntry[]) =>
  list.map((e, i) => ({ e, i })).sort((a, b) => rank(a.e) - rank(b.e) || a.i - b.i)

const NO_RECOIL: RecoilSpec = { mass: 4, impulse: 0, rise: 0, roll: 0, yaw: 0, stock: true }

function merge(entries: readonly TrenchGunEntry[], id: string): TrenchGunProfile | null {
  const list = entries.filter((e) => e.id === id)
  if (!list.length) return null
  if (!list.some((e) => e.base)) return null
  const order = sorted(list)
  const out: TrenchGunProfile = { id, wear: {}, recoil: { ...NO_RECOIL }, flash: null, worldBrass: true, reflect: 0.6 }
  for (const { e } of order) {
    for (const role of ROLES) {
      if (!e.wear || !(role in e.wear)) continue
      const w = e.wear[role]
      if (w === null) delete out.wear[role]
      else if (w) {
        const was = out.wear[role]
        if (was) out.wear[role] = { ...was, ...w }
        else if (w.finish) out.wear[role] = { seed: 1, bump: 0.05, repeat: [1, 1], turn: false, rough: 1, metal: 1, ...w } as Wear
      }
    }
    if (e.recoil) out.recoil = { ...out.recoil, ...e.recoil }
    if (e.flash === null) out.flash = null
    else if (e.flash) out.flash = { size: 0.1, ...out.flash, ...e.flash }
    if (e.worldBrass !== undefined) out.worldBrass = e.worldBrass
    if (e.reflect !== undefined) out.reflect = e.reflect
  }
  return out
}

export function createRegistry() {
  const entries: TrenchGunEntry[] = []
  const cache = new Map<string, TrenchGunProfile | null>()
  return {
    /** Add a base profile or an override. Returns a function that takes it out again. */
    register(entry: TrenchGunEntry): () => void {
      entries.push(entry)
      cache.clear()
      return () => {
        const i = entries.indexOf(entry)
        if (i >= 0) entries.splice(i, 1)
        cache.clear()
      }
    },
    /** The merged profile, or null when no base profile exists for the gun (the stock look keeps it). */
    profile(id: string): TrenchGunProfile | null {
      if (!cache.has(id)) cache.set(id, merge(entries, id))
      return cache.get(id)!
    },
    /** Decorate hooks for a gun, in the same order as the merge. */
    decorators(id: string): NonNullable<TrenchGunEntry['decorate']>[] {
      return sorted(entries.filter((e) => e.id === id && e.decorate)).map(({ e }) => e.decorate!)
    },
    ids(): string[] { return [...new Set(entries.map((e) => e.id))] },
  }
}
export type TrenchRegistry = ReturnType<typeof createRegistry>

/** The registry the trench view model uses. */
export const trenchGuns = createRegistry()
export const registerTrenchGun = (entry: TrenchGunEntry) => trenchGuns.register(entry)
