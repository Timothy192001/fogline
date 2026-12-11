// Weapon racks (plan Step 26): plain rules, tested. A rack is a board on a trench wall with a gun hung on it
// and its outline chalked round it. Use it to buy that gun, or, if you already carry it, a full load of
// ammunition for half the price. You carry two guns; buying a third drops the one in your hands (Step 45: on the ground, to pick up again).

import { GUNS, type GunId } from './guns.ts'
import { NET } from './trenchnet.ts'
import { RUIN } from './ruin.ts'

export interface RackSpot { gun: GunId; x: number; z: number; y: number; facing: 'n' | 's' | 'e' | 'w'; area: string }

/** Tim: prices (Pay), the ammo share, how many guns you carry, what an ammunition box costs, and where racks hang. */
export const RACKS = {
  price: Object.fromEntries(Object.values(GUNS).map((g) => [g.id, g.price])) as Record<GunId, number>, // from GUNS (Step 36)
  /** A full load of ammunition (magazine and spare) costs this share of the gun's price. */
  ammoShare: 0.5,
  /** Guns carried at once (Pack Mule, Step 29, makes it 3). */
  carry: 2,
  /** An ammunition box along the line (Hold the Line only; free in Last Stand). */
  boxCost: 50,
  /** Where: x, z of the board's face, y of its middle (m); `facing`: the way the board faces (n = toward -z, no-man's-land);
   *  `area`: the part of the map it's in (a gate opens it). */
  spots: [
    { gun: 'rifle', x: -9, z: 0.93, y: -0.62, facing: 'n', area: 'line' }, // fire trench, back wall, near the start
    { gun: 'shotgun', x: 21, z: 0.93, y: -0.62, facing: 'n', area: 'line' }, // fire trench, back wall
    { gun: 'pistol', x: NET.slots.rack[0], z: NET.slots.rack[1] + 0.02, y: -0.55, facing: 's', area: 'support' }, // support line, its front wall
    { gun: 'semi', x: -27, z: 0.93, y: -0.62, facing: 'n', area: 'line' }, // fire trench, back wall (Step 38)
    { gun: 'smg', x: -16, z: NET.slots.rack[1] + 0.02, y: -0.55, facing: 's', area: 'support' }, // support line, its front wall (Step 38)
    { gun: 'mg', x: RUIN.slots.rack[0] - 0.02, z: RUIN.slots.rack[1], y: 1.35, facing: 'e', area: 'ruin' }, // the ruined farm, its west wall (ruin y added by the game)
  ] as RackSpot[],
}

export type RackOffer =
  | { kind: 'gun'; cost: number; drops: GunId | null }
  | { kind: 'ammo'; cost: number }
  | { kind: 'full'; cost: 0 }

/** What this rack offers someone carrying `owned` (with `held` in their hands); `full`: is that gun's ammo full? */
export function rackOffer(gun: GunId, owned: readonly GunId[], held: GunId, full: boolean, carry = RACKS.carry): RackOffer {
  if (owned.includes(gun)) return full ? { kind: 'full', cost: 0 } : { kind: 'ammo', cost: ammoPrice(gun) }
  return { kind: 'gun', cost: RACKS.price[gun], drops: owned.length >= carry ? held : null }
}

export function ammoPrice(gun: GunId): number { return Math.round(RACKS.price[gun] * RACKS.ammoShare) }

/** What the prompt says for an offer. */
export function rackLabel(name: string, o: RackOffer): string {
  if (o.kind === 'full') return `${name}: ammunition full`
  if (o.kind === 'ammo') return `buy ${name} ammunition`
  return o.drops ? `buy the ${name} (drops what you hold)` : `buy the ${name}`
}

/** The guns carried after buying `gun` (put where the dropped one was, so the swap order stays the same). */
export function afterBuy(owned: readonly GunId[], held: GunId, gun: GunId, carry = RACKS.carry): GunId[] {
  if (owned.includes(gun)) return [...owned]
  if (owned.length < carry) return [...owned, gun]
  return owned.map((g) => (g === held ? gun : g))
}
