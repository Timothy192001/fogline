// The guns' numbers (plan Step 33: the rules core): magazine, rate, damage, spread, reload. Plain data shared by the
// game (guns.ts builds the models; viewmodel.ts and combat.ts read these) and the simulator (tools/sim.ts).

export type GunId = 'rifle' | 'pistol' | 'mg' | 'shotgun'

export interface GunDef {
  id: GunId
  name: string
  /** Rounds in the gun when full, and spare rounds you start with. */
  mag: number
  spare: number
  /** Seconds between shots (for the rifle this includes working the bolt). */
  interval: number
  auto: boolean
  /** Damage by body part group (per pellet for a shotgun). Head is always a kill for rifle/mg. */
  damage: { head: number; torso: number; limb: number }
  /** Spread (degrees) from the hip and aiming. A shotgun's pellets spread this far around the aim. */
  hipSpread: number
  adsSpread: number
  /** Camera kick (radians) per shot. */
  kick: number
  /** Field of view when aiming. */
  adsFov: number
  /** Reload time (s): `reload` for a full empty reload (shotgun: per shell). */
  reload: number
  sound: string
  range: number
  /** Balls per shot (shotgun); 1 when left out. */
  pellets?: number
  /** Upgraded at the Armourer's Bench (Step 30), and its report's pitch (1 = as recorded). */
  upgraded?: boolean
  pitch?: number
}

export const GUNS: Record<GunId, GunDef> = {
  rifle: {
    id: 'rifle', name: 'Service rifle', mag: 10, spare: 50, interval: 1.05, auto: false,
    damage: { head: 999, torso: 110, limb: 70 }, hipSpread: 2.2, adsSpread: 0.08, kick: 0.05, adsFov: 40,
    reload: 2.9, sound: 'rifle', range: 220,
  },
  pistol: {
    id: 'pistol', name: 'Revolver', mag: 6, spare: 36, interval: 0.34, auto: false,
    damage: { head: 999, torso: 55, limb: 35 }, hipSpread: 1.6, adsSpread: 0.45, kick: 0.04, adsFov: 58,
    reload: 2.4, sound: 'pistol', range: 90,
  },
  mg: {
    id: 'mg', name: 'Light machine gun', mag: 47, spare: 141, interval: 0.11, auto: true,
    damage: { head: 999, torso: 70, limb: 45 }, hipSpread: 3.2, adsSpread: 0.6, kick: 0.018, adsFov: 50,
    reload: 3.6, sound: 'mg', range: 200,
  },
  shotgun: {
    id: 'shotgun', name: 'Trench shotgun', mag: 6, spare: 24, interval: 0.85, auto: false, pellets: 9,
    damage: { head: 999, torso: 32, limb: 24 }, hipSpread: 4.2, adsSpread: 3.0, kick: 0.11, adsFov: 52,
    reload: 0.55, sound: 'shotgun', range: 45,
  },
}
