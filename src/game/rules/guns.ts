// The guns' numbers (plan Steps 33 and 36): one table holds everything about each gun: magazine, rate, damage
// and falloff, spread, reload, how far it is heard, what it costs on a rack, how often the Crate gives it, what
// ammunition it takes, and its look and feel (flash, smoke, shake). Plain data shared by the game (guns.ts builds
// the models; viewmodel.ts, combat.ts, racks and the Crate read these) and the simulator (tools/sim.ts).

export type GunId = 'rifle' | 'pistol' | 'mg' | 'shotgun' | 'semi' | 'smg' | 'scoped' | 'flamer' | 'coil'

/** Ammunition families. A gun only ever takes its own family (racks, crates and ammo boxes give the right one). */
export type AmmoId = 'rifle' | 'pistol' | 'shell' | 'drum' | 'fuel' | 'cell'

export const AMMO: Record<AmmoId, { name: string }> = {
  rifle: { name: 'rifle rounds' },
  pistol: { name: 'pistol rounds' },
  shell: { name: 'shotgun shells' },
  drum: { name: 'machine-gun drums' },
  fuel: { name: 'fuel' },
  cell: { name: 'coil cells' },
}

/** Look and feel per shot. */
export interface GunFx {
  /** Report volume (0..1), screen shake, muzzle light intensity, smoke puff size (1 = rifle). */
  volume: number
  shake: number
  flash: number
  smoke: number
  /** Hits closer than this (m) can blow off limbs and heads; 0 = never (the revolver). */
  goreRange: number
}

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
  /** Looks through a telescopic sight when aimed (Step 39): the scope view replaces the gun. */
  scope?: boolean
  /** Weapon mods fitted (Step 44, rules/mods.ts) and what they change: a bayonet lug, gun swaps take this share of the
   *  time, the muzzle flash and the noise (radius) this share. */
  mods?: string[]
  lug?: boolean
  swap?: number
  flashMul?: number
  noiseMul?: number
  /** Upgraded at the Armourer's Bench (Step 30), and its report's pitch (1 = as recorded). */
  upgraded?: boolean
  pitch?: number
  /** Ammunition family. */
  ammo: AmmoId
  /** Held in one hand (pistols) or two. */
  hold: 'one' | 'two'
  /** How it loads: stripper clips, shells one by one, a break-open cylinder, a pan, or a box magazine. */
  feed: 'clip' | 'tube' | 'cylinder' | 'pan' | 'box' | 'fuel'
  /** Rack price (Pay) and the Crate's weight for it (0 = never from the Crate). */
  price: number
  crate: number
  /** Damage falloff: full to `start` m, then down to `min` (share) at `end` m. min 1 = no falloff. */
  falloff: { start: number; end: number; min: number }
  /** How many bodies a round can pass through after the first (Step 37). 0 for pellets. */
  pen: number
  /** Movement speed share while carried (1 = no slower). */
  mobility: number
  /** How far it is heard (m) and how loud (0..1). */
  noise: [number, number]
  /** Extra spread share while moving (0 = none). */
  moveSpread: number
  fx: GunFx
}

export const GUNS: Record<GunId, GunDef> = {
  rifle: {
    id: 'rifle', name: 'Service rifle', mag: 10, spare: 50, interval: 1.05, auto: false,
    damage: { head: 999, torso: 110, limb: 70 }, hipSpread: 2.2, adsSpread: 0.08, kick: 0.05, adsFov: 40,
    reload: 2.9, sound: 'rifle', range: 220,
    hold: 'two', feed: 'clip', ammo: 'rifle', price: 600, crate: 18, falloff: { start: 220, end: 220, min: 1 }, pen: 2, mobility: 1, noise: [120, 0.9],
    moveSpread: 0.8, fx: { volume: 1, shake: 0.12, flash: 45, smoke: 1, goreRange: Infinity },
  },
  pistol: {
    id: 'pistol', name: 'Revolver', mag: 6, spare: 36, interval: 0.34, auto: false,
    damage: { head: 999, torso: 55, limb: 35 }, hipSpread: 1.6, adsSpread: 0.45, kick: 0.04, adsFov: 58,
    reload: 2.4, sound: 'pistol', range: 90,
    hold: 'one', feed: 'cylinder', ammo: 'pistol', price: 500, crate: 22, falloff: { start: 90, end: 90, min: 1 }, pen: 1, mobility: 1, noise: [80, 0.6],
    moveSpread: 0.8, fx: { volume: 0.8, shake: 0.05, flash: 25, smoke: 0.6, goreRange: 0 },
  },
  mg: {
    id: 'mg', name: 'Light machine gun', mag: 47, spare: 141, interval: 0.11, auto: true,
    damage: { head: 999, torso: 70, limb: 45 }, hipSpread: 3.2, adsSpread: 0.6, kick: 0.018, adsFov: 50,
    reload: 3.6, sound: 'mg', range: 200,
    hold: 'two', feed: 'pan', ammo: 'drum', price: 1800, crate: 28, falloff: { start: 200, end: 200, min: 1 }, pen: 2, mobility: 1, noise: [140, 1],
    moveSpread: 0.8, fx: { volume: 1, shake: 0.05, flash: 45, smoke: 0.45, goreRange: Infinity },
  },
  shotgun: {
    id: 'shotgun', name: 'Trench shotgun', mag: 6, spare: 24, interval: 0.85, auto: false, pellets: 9,
    damage: { head: 999, torso: 32, limb: 24 }, hipSpread: 4.2, adsSpread: 3.0, kick: 0.11, adsFov: 52,
    reload: 0.55, sound: 'shotgun', range: 45,
    hold: 'two', feed: 'tube', ammo: 'shell', price: 1200, crate: 32, falloff: { start: 45, end: 45, min: 1 }, pen: 0, mobility: 1, noise: [110, 0.85],
    moveSpread: 0, fx: { volume: 1, shake: 0.05, flash: 60, smoke: 1.6, goreRange: 9 },
  },
  // Step 38: a self-loading pistol (quick to reload, quieter) and a trench submachine gun (fast, weak at range)
  semi: {
    id: 'semi', name: 'Self-loading pistol', mag: 7, spare: 49, interval: 0.2, auto: false,
    damage: { head: 999, torso: 50, limb: 32 }, hipSpread: 1.5, adsSpread: 0.4, kick: 0.035, adsFov: 58,
    reload: 1.6, sound: 'semi', range: 80,
    hold: 'one', feed: 'box', ammo: 'pistol', price: 750, crate: 16, falloff: { start: 30, end: 70, min: 0.7 }, pen: 1, mobility: 1, noise: [65, 0.5],
    moveSpread: 0.6, fx: { volume: 0.7, shake: 0.04, flash: 22, smoke: 0.5, goreRange: 0 },
  },
  smg: {
    id: 'smg', name: 'Trench sweeper', mag: 32, spare: 160, interval: 0.075, auto: true,
    damage: { head: 999, torso: 38, limb: 26 }, hipSpread: 2.6, adsSpread: 0.9, kick: 0.012, adsFov: 54,
    reload: 2.2, sound: 'smg', range: 120,
    hold: 'two', feed: 'box', ammo: 'pistol', price: 1400, crate: 22, falloff: { start: 15, end: 45, min: 0.55 }, pen: 1, mobility: 1, noise: [90, 0.75],
    moveSpread: 0.5, fx: { volume: 0.85, shake: 0.03, flash: 30, smoke: 0.4, goreRange: 12 },
  },
  // Step 39: the service rifle with a long side-mounted telescope; from the Crate only, and rare
  scoped: {
    id: 'scoped', name: 'Scoped rifle', mag: 5, spare: 30, interval: 1.25, auto: false, scope: true,
    damage: { head: 999, torso: 170, limb: 95 }, hipSpread: 3.2, adsSpread: 0.02, kick: 0.06, adsFov: 15,
    reload: 3.2, sound: 'rifle', range: 260, pitch: 0.92,
    hold: 'two', feed: 'clip', ammo: 'rifle', price: 2000, crate: 6, falloff: { start: 260, end: 260, min: 1 }, pen: 3, mobility: 0.95, noise: [130, 0.95],
    moveSpread: 1.2, fx: { volume: 1, shake: 0.14, flash: 45, smoke: 1, goreRange: Infinity },
  },
  // Step 41: a flamethrower: a fuel tank (the magazine, 5 s of fire) and one spare; no bullets (rules/flame.ts)
  flamer: {
    id: 'flamer', name: 'Flamethrower', mag: 100, spare: 100, interval: 0.05, auto: true,
    damage: { head: 0, torso: 0, limb: 0 }, hipSpread: 0, adsSpread: 0, kick: 0.002, adsFov: 60,
    reload: 2.6, sound: '', range: 7,
    hold: 'two', feed: 'fuel', ammo: 'fuel', price: 2500, crate: 5, falloff: { start: 7, end: 7, min: 1 }, pen: 0, mobility: 0.9, noise: [60, 0.6],
    moveSpread: 0, fx: { volume: 0, shake: 0.01, flash: 0, smoke: 0, goreRange: 0 },
  },
  // Step 43: the Storm Coil, a weird-science arc gun; from the Crate only and very rare (rules/coil.ts does the arcs)
  coil: {
    id: 'coil', name: 'Storm Coil', mag: 12, spare: 36, interval: 0.7, auto: false,
    damage: { head: 0, torso: 0, limb: 0 }, hipSpread: 0, adsSpread: 0, kick: 0.03, adsFov: 55,
    reload: 2.4, sound: '', range: 32,
    hold: 'two', feed: 'box', ammo: 'cell', price: 9000, crate: 2, falloff: { start: 32, end: 32, min: 1 }, pen: 0, mobility: 0.9, noise: [90, 0.8],
    moveSpread: 0, fx: { volume: 0, shake: 0.18, flash: 0, smoke: 0, goreRange: 0 },
  },
}

/** Damage share at distance `t` (falloff). */
export function falloffAt(def: GunDef, t: number): number {
  const f = def.falloff
  if (t <= f.start || f.end <= f.start) return t <= f.start ? 1 : f.min
  return 1 - (1 - f.min) * Math.min(1, (t - f.start) / (f.end - f.start))
}

/** Damage for a hit on `part` at `t` metres (before any upgrades: those are already in `def`). */
export function gunDamage(def: GunDef, part: string, t: number): number {
  const d = part === 'head' ? def.damage.head : part === 'torso' || part === 'pelvis' ? def.damage.torso : def.damage.limb
  return part === 'head' ? d : d * falloffAt(def, t)
}

/** Penetration (Step 37): each body a round passes through takes this share off what it does next. */
export const PEN = { loss: 0.35 }

/** Damage for the `pass`th body a round hits (0 = the first): falloff, then 35% less per body passed through. */
export function passDamage(def: GunDef, part: string, t: number, pass: number): number {
  return gunDamage(def, part, t) * (1 - PEN.loss) ** pass
}
