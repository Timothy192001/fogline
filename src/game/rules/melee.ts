// Melee rules (plan Step 11): which zombie a swing hits and how hard. Plain code, tested.

export interface MeleeDef {
  id: string
  name: string
  /** Reach (m) from the player's feet, flat. */
  reach: number
  /** Half-angle of the swing (degrees) around where you face. */
  cone: number
  /** Time from the press to the blow landing, then until you can swing again (s). */
  windup: number
  recover: number
  damage: { head: number; torso: number; limb: number }
  /** Shove (m) on a hit. */
  knock: number
  /** Stamina per swing. */
  stamina: number
  /** Kinds that a head blow kills outright (others just take `damage.head`). */
  headKills: string[]
}

/** Tuning (Tim: change these). The bayonet, club and entrenching tool (Step 42) add rows here. */
export const MELEE: Record<string, MeleeDef> = {
  butt: {
    id: 'butt', name: 'Rifle butt', reach: 1.9, cone: 42, windup: 0.14, recover: 0.42,
    damage: { head: 140, torso: 75, limb: 55 }, knock: 0.55, stamina: 12, headKills: ['shambler', 'runner', 'crawler'],
  },
}

export interface Target { x: number; z: number; alive: boolean }

/** The nearest live target inside the swing: within `reach` of (x, z) and `cone` degrees of `yaw`
 *  (yaw 0 faces -z, positive turns left, as the player's yaw). Returns its index or -1. */
export function pickTarget(list: Target[], x: number, z: number, yaw: number, def: MeleeDef): number {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw)
  const cos = Math.cos((def.cone * Math.PI) / 180)
  let best = -1, bestD = Infinity
  for (let i = 0; i < list.length; i++) {
    const t = list[i]
    if (!t.alive) continue
    const dx = t.x - x, dz = t.z - z
    const d = Math.hypot(dx, dz)
    if (d > def.reach || d < 1e-6) { if (d < 1e-6 && d < bestD) { best = i; bestD = d } continue }
    if ((dx * fx + dz * fz) / d < cos) continue
    if (d < bestD) { best = i; bestD = d }
  }
  return best
}

/** Damage for a blow on `part` of a zombie of `kind`. */
export function meleeDamage(def: MeleeDef, kind: string, part: 'head' | 'torso' | 'limb'): { amount: number; kills: boolean } {
  if (part === 'head') return { amount: def.damage.head, kills: def.headKills.includes(kind) }
  return { amount: part === 'torso' ? def.damage.torso : def.damage.limb, kills: false }
}

/** The swing's shape over its length, u = 0..1: a short pull back (negative), the blow, then easing home. */
export function swingCurve(u: number): number {
  if (u <= 0 || u >= 1) return 0
  if (u < 0.25) return -0.5 * Math.sin((u / 0.25) * Math.PI / 2)
  if (u < 0.42) return -0.5 + 1.5 * ((u - 0.25) / 0.17)
  return (1 - (u - 0.42) / 0.58) ** 2
}
