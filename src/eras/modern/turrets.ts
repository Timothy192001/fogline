// Genre C15 (pure): the auto-turret (Turrets research). A powered turret in the yard shoots the nearest of the dead
// it can see within range, a round from the colony's ammo each shot. Plain code (plan rule R6).

/** Tim: the turret. range m, seconds between shots, damage a shot, its health, rounds per unit of ammo. */
export const TURRET = { rangeM: 26, everySec: 0.45, damage: 45, hp: 900, roundsPerAmmo: 10 }

export interface Turret { x: number; z: number; cool: number; loose: number; yaw: number }
export const newTurret = (x: number, z: number): Turret => ({ x, z, cool: 0, loose: 0, yaw: 0 })

/** One step. `targets`: the living dead (x, z, uid). Draws ammo from `stock` a unit at a time. Returns the uid shot, or null. */
export function turretStep(t: Turret, dt: number, targets: readonly { uid: number; x: number; z: number }[], stock: { ammo: number }, powered: boolean): number | null {
  t.cool = Math.max(0, t.cool - dt)
  if (!powered || t.cool > 0) return null
  let best: { uid: number; x: number; z: number } | null = null, bd = TURRET.rangeM
  for (const d of targets) { const dd = Math.hypot(d.x - t.x, d.z - t.z); if (dd < bd) { bd = dd; best = d } }
  if (!best) return null
  if (t.loose <= 0) {
    if (stock.ammo < 1) return null
    stock.ammo = Math.round((stock.ammo - 1) * 100) / 100
    t.loose = TURRET.roundsPerAmmo
  }
  t.loose--
  t.cool = TURRET.everySec
  t.yaw = Math.atan2(best.x - t.x, best.z - t.z)
  return best.uid
}
