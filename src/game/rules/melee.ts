// Melee rules (plan Step 11): which zombie a swing hits and how hard. Plain code, tested.
// Step 42: the bayonet, trench club and entrenching tool, each its own reach, timing, stamina and sound.

import type { GunId } from './guns.ts'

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
  /** Zombies one swing can hit (the club's wide swing takes two). */
  hits: number
  /** Seconds a hit zombie is knocked flat (0: none). Not tanks. */
  stun: number
  /** Rebuilding a barricade takes this share of the usual time (the entrenching tool digs faster). */
  dig: number
  /** Swing sound, its pitch, and the sound of the blow. */
  sound: string
  rate: number
  blow: string
  /** Pay at its rack (0: free to take). */
  price: number
}

export type MeleeId = 'butt' | 'bayonet' | 'club' | 'spade'

/** Tuning (Tim: change these). The bayonet, club and entrenching tool (Step 42) add rows here. */
/** Step 86: blows on the Mudborn (aim at it, close enough). Its glowing spots take them like bullets do (rules/mudborn.ts).
 *  Tim: `reachPlus` is extra reach for its bulk (m), `damageMul` scales a torso blow. */
export const MELEE_ON_BOSS = { reachPlus: 0.8, damageMul: 1 }

export const MELEE: Record<MeleeId, MeleeDef> = {
  butt: {
    id: 'butt', name: 'Rifle butt', reach: 1.9, cone: 42, windup: 0.14, recover: 0.42,
    damage: { head: 140, torso: 75, limb: 55 }, knock: 0.55, stamina: 12, headKills: ['shambler', 'runner', 'crawler'],
    hits: 1, stun: 0, dig: 1, sound: 'swing', rate: 0.95, blow: 'thud', price: 0,
  },
  // fixed to the rifle: a straight stab with the longest reach, narrow
  bayonet: {
    id: 'bayonet', name: 'Bayonet', reach: 2.6, cone: 20, windup: 0.11, recover: 0.36,
    damage: { head: 220, torso: 125, limb: 70 }, knock: 0.25, stamina: 10, headKills: ['shambler', 'runner', 'crawler'],
    hits: 1, stun: 0, dig: 1, sound: 'stab', rate: 1, blow: 'flesh', price: 500,
  },
  // heavy and slow, a wide swing that can take two and knocks them flat
  club: {
    id: 'club', name: 'Trench club', reach: 2.1, cone: 70, windup: 0.27, recover: 0.55,
    damage: { head: 190, torso: 115, limb: 90 }, knock: 1.1, stamina: 20, headKills: ['shambler', 'runner', 'crawler'],
    hits: 2, stun: 1.6, dig: 1, sound: 'swing', rate: 0.72, blow: 'thud', price: 900,
  },
  // quick chops for little breath; rebuilds barricades twice as fast
  spade: {
    id: 'spade', name: 'Entrenching tool', reach: 1.9, cone: 45, windup: 0.08, recover: 0.28,
    damage: { head: 120, torso: 65, limb: 60 }, knock: 0.4, stamina: 7, headKills: ['shambler', 'crawler'],
    hits: 1, stun: 0, dig: 0.5, sound: 'swing', rate: 1.25, blow: 'chop', price: 0,
  },
}

/** Where the melee weapons hang (boards like the gun racks). x, z of the board's face, y of its middle; `facing` the way it faces. */
export interface MeleeRack { id: MeleeId; x: number; z: number; y: number; facing: 'n' | 's' | 'e' | 'w'; area: string }
export const MELEE_RACKS: MeleeRack[] = [
  { id: 'bayonet', x: 3, z: 0.93, y: -0.62, facing: 'n', area: 'line' }, // fire trench, back wall
  { id: 'club', x: 16, z: 0.93, y: -0.62, facing: 'n', area: 'line' }, // fire trench, back wall
  { id: 'spade', x: -11, z: 39.32, y: -0.55, facing: 's', area: 'support' }, // support line, its front wall: free to take
]

/** Guns with a bayonet lug: with any other gun in your hands the bayonet isn't on and you strike with the butt. */
export const BAYONET_GUNS: readonly GunId[] = ['rifle', 'scoped']

/** The blow you strike carrying melee weapon `owned` with `gun` in your hands (`lug`: a bayonet lug mod is fitted, Step 44). */
export function meleeFor(owned: MeleeId, gun: GunId, lug = false): MeleeDef {
  if (owned === 'bayonet' && !BAYONET_GUNS.includes(gun) && !lug) return MELEE.butt
  return MELEE[owned]
}

/** What a melee rack offers: you carry one melee weapon; taking another leaves yours on the rack. */
export function meleeOffer(id: MeleeId, owned: MeleeId): { kind: 'have' } | { kind: 'take'; cost: number; drops: MeleeId | null } {
  if (owned === id) return { kind: 'have' }
  return { kind: 'take', cost: MELEE[id].price, drops: owned === 'butt' ? null : owned }
}

export interface Target { x: number; z: number; alive: boolean }

/** Up to `def.hits` live targets inside the swing, nearest first (indices). */
export function pickTargets(list: Target[], x: number, z: number, yaw: number, def: MeleeDef): number[] {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw)
  const cos = Math.cos((def.cone * Math.PI) / 180)
  const got: { i: number; d: number }[] = []
  for (let i = 0; i < list.length; i++) {
    const t = list[i]
    if (!t.alive) continue
    const dx = t.x - x, dz = t.z - z
    const d = Math.hypot(dx, dz)
    if (d > def.reach) continue
    if (d > 1e-6 && (dx * fx + dz * fz) / d < cos) continue
    got.push({ i, d })
  }
  got.sort((a, b) => a.d - b.d)
  return got.slice(0, def.hits).map((g) => g.i)
}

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
