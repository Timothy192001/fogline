// What the shared arsenal does to each trench gun: shared PBR wear on its stock materials, its
// weighted recoil, its flash. Plain data with no three import, so node tests it. Each gun's numbers
// live in its own file under guns/ and register themselves (registry.ts).
import type { Finish } from '../../shared/arsenal/finish.ts'
import type { RecoilSpec } from './recoil.ts'

/** The stock trench gun materials (guns.ts gunMats) the wear is laid over. */
export const ROLES = ['wood', 'steel', 'worn', 'dark', 'brass', 'grip', 'sling'] as const
export type Role = (typeof ROLES)[number]

/** The shared finish tile laid over a stock material. The stock colour map (the period grain,
 *  bluing and rust) stays. The tile adds relief, roughness and metal variation: pores and fibres
 *  in the walnut, machining marks, edge rubs and oxide on the steel. */
export interface Wear {
  finish: Finish
  /** Seed for the tile, so two steels don't wear alike. */
  seed: number
  /** Relief depth (three's bumpScale). */
  bump: number
  /** Tile repeats over the part's UVs (u, v). */
  repeat: readonly [number, number]
  /** Turn the tile a quarter so its fibres or machining marks run along the gun. The trench parts
   *  are mapped with v along the barrel, the shared tile draws its lines along u. */
  turn: boolean
  /** Multiply the stock roughness and metalness, once the tile's own average is divided out
   *  (1 keeps the stock gun's average, the tile only adds the variation). */
  rough: number
  metal: number
}

export interface Flash {
  /** Size of the flash star (m) at the muzzle, before the mods' flashMul. */
  size: number
}

export interface TrenchGunProfile {
  id: string
  wear: Partial<Record<Role, Wear>>
  recoil: RecoilSpec
  /** null: no report to light up (the flamethrower, the coil), the stock look keeps it. */
  flash: Flash | null
  /** Throw spent cases into the world (they land on the duckboards) instead of the stock view-model ones. */
  worldBrass: boolean
  /** How strongly the world's lights (moon, fires, flares, the searchlight) reflect off the steel. */
  reflect: number
}

/** The stock wear for each role. Gun files may change any of it. */
export const ROLE_WEAR: Record<Role, Wear> = {
  // oiled walnut, darkened where hands and mud have been
  wood: { finish: 'walnut', seed: 11, bump: 0.12, repeat: [2, 3], turn: true, rough: 1, metal: 1 },
  // blued steel: receivers, barrels, bands
  steel: { finish: 'blued', seed: 23, bump: 0.05, repeat: [2, 2], turn: true, rough: 1, metal: 1 },
  // the bright worked parts: bolt, cylinder, hammer
  worn: { finish: 'blued', seed: 37, bump: 0.04, repeat: [2, 2], turn: true, rough: 0.9, metal: 1 },
  // dark parkerised / pitted parts
  dark: { finish: 'blued', seed: 53, bump: 0.06, repeat: [2, 2], turn: true, rough: 1.12, metal: 0.95 },
  brass: { finish: 'brass', seed: 61, bump: 0.03, repeat: [1, 1], turn: false, rough: 1, metal: 1 },
  // hard rubber and horn grip panels
  grip: { finish: 'polymer', seed: 71, bump: 0.08, repeat: [2, 2], turn: false, rough: 1, metal: 1 },
  // leather sling, caked with trench mud
  sling: { finish: 'mud', seed: 83, bump: 0.25, repeat: [2, 4], turn: true, rough: 1, metal: 1 },
}

/** Every stock role with its stock wear (a gun file can start from this). */
export const allRoles = (): Partial<Record<Role, Wear>> => ({ ...ROLE_WEAR })
