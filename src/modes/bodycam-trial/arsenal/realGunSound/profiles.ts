// What each Bodycam gun sounds like, as data. Seconds, Hz, linear gains.
// No three, no Web Audio and no DOM: synth.ts turns these into samples and
// the engine plays them, so the same tables can drive the trench game later.
//
// All four are original generic guns. The numbers come from how such guns
// behave, not from any recording: a compact 9 mm-class pistol, a 12-gauge
// pump gun, a magnum-class six-shot revolver and a short-barrelled
// intermediate-calibre carbine, each heard by a chest microphone about half a
// metre behind and below the muzzle.

export type GunId = 'pistol' | 'shotgun' | 'revolver' | 'carbine'
export const GUN_IDS: readonly GunId[] = ['pistol', 'shotgun', 'revolver', 'carbine']

/** Band-limited noise burst: quick attack, exponential decay. */
export interface Burst { gain: number; decay: number; low: number; high: number; length: number; at?: number; attack?: number }
/** Falling sine: the low push of the blast in the chest. */
export interface Thump { gain: number; from: number; to: number; decay: number }
/** One struck metal part: partials [Hz, decay s, gain]. */
export type Partial = readonly [freq: number, decay: number, gain: number]
export interface Strike { at: number; gain: number; partials: readonly Partial[]; scrape?: number }

export interface ReportProfile {
  /** Seconds of buffer. The room's tail comes from the convolver. */
  length: number
  /** Pressure N-wave of the muzzle blast (and the bullet's crack when supersonic). */
  wave: { gain: number; width: number }
  /** The sharp transient: a few milliseconds of very bright noise. */
  crack: Burst
  /** The bright body that follows the crack. */
  body: Burst
  /** The low thump. */
  thump: Thump
  /** Blast noise that lingers in the barrel and the air near the shooter. */
  blast: Burst
  /** Mechanical action heard inside the report: slide, bolt, hammer. */
  action: readonly Strike[]
  /** Peak of the cached buffer. */
  peak: number
}

export type CasingKind = 'brass9' | 'brassRifle' | 'brassRevolver' | 'hull'

export interface GunSound {
  id: GunId
  report: ReportProfile
  /** Playback gain for the report, against the pistol at 1. */
  level: number
  /** Per-shot spread: pitch as a playback-rate fraction, level in dB. */
  vary: { pitch: number; db: number }
  /** Buffers cached per gun; a phone keeps fewer. */
  variants: number
  /** Send into the room's early reflections and tail, and on into the building. */
  tail: number
  far: number
  /** How hard the vest microphone's gain closes after the shot (0..1). */
  slam: number
  /** Ejected case and when it hits the floor after the shot. Null: nothing
   * leaves the gun on firing (the revolver keeps its cases, the pump gun
   * throws its hull on the pump stroke). */
  casing: { kind: CasingKind; lands: readonly [number, number] } | null
}

const pistol: GunSound = {
  id: 'pistol',
  report: {
    length: 0.6,
    wave: { gain: 1.5, width: 0.00032 },
    crack: { gain: 1.8, decay: 0.0024, low: 2200, high: 12500, length: 0.03, attack: 0.00005 },
    body: { gain: 1.6, decay: 0.026, low: 190, high: 2800, length: 0.2, attack: 0.0002 },
    thump: { gain: 1.35, from: 165, to: 46, decay: 0.065 },
    blast: { gain: 0.2, decay: 0.1, low: 280, high: 1500, length: 0.45, at: 0.001, attack: 0.004 },
    action: [
      // Slide slamming back into the frame, then running home and locking.
      { at: 0.022, gain: 0.2, partials: [[2350, 0.006, 1], [3750, 0.005, 0.75], [5900, 0.003, 0.5]] },
      { at: 0.056, gain: 0.24, partials: [[1900, 0.008, 1], [3150, 0.006, 0.72], [4700, 0.004, 0.45]], scrape: 0.012 },
    ],
    peak: 0.95,
  },
  level: 1,
  vary: { pitch: 0.035, db: 1.2 },
  variants: 4,
  tail: 1,
  far: 0.55,
  slam: 0.6,
  casing: { kind: 'brass9', lands: [0.58, 0.68] },
}

const shotgun: GunSound = {
  id: 'shotgun',
  report: {
    length: 0.95,
    // Subsonic shot: the blast is the whole sound, wide and deep.
    wave: { gain: 1.3, width: 0.00062 },
    crack: { gain: 1.1, decay: 0.0042, low: 1400, high: 9500, length: 0.04, attack: 0.0001 },
    body: { gain: 1.9, decay: 0.055, low: 110, high: 1900, length: 0.38, attack: 0.0005 },
    thump: { gain: 2.1, from: 120, to: 32, decay: 0.13 },
    blast: { gain: 0.42, decay: 0.2, low: 160, high: 1100, length: 0.85, at: 0.002, attack: 0.008 },
    action: [],
    peak: 0.97,
  },
  level: 1.45,
  vary: { pitch: 0.03, db: 1 },
  variants: 3,
  tail: 1.25,
  far: 0.9,
  slam: 1,
  casing: null,
}

const revolver: GunSound = {
  id: 'revolver',
  report: {
    length: 0.75,
    wave: { gain: 1.7, width: 0.00042 },
    crack: { gain: 2, decay: 0.003, low: 1800, high: 12000, length: 0.035, attack: 0.00005 },
    body: { gain: 1.75, decay: 0.04, low: 150, high: 2600, length: 0.28, attack: 0.0003 },
    thump: { gain: 1.7, from: 140, to: 38, decay: 0.09 },
    // Gas spitting from the gap between cylinder and barrel: a second,
    // ragged layer of blast either side of the frame.
    blast: { gain: 0.34, decay: 0.14, low: 400, high: 3200, length: 0.6, at: 0.0005, attack: 0.002 },
    action: [
      // No slide. The hand and frame take a hard, short ring from the recoil.
      { at: 0.004, gain: 0.08, partials: [[1450, 0.012, 1], [2900, 0.008, 0.5]] },
    ],
    peak: 0.97,
  },
  level: 1.3,
  vary: { pitch: 0.03, db: 1 },
  variants: 3,
  tail: 1.15,
  far: 0.75,
  slam: 0.85,
  casing: null,
}

const carbine: GunSound = {
  id: 'carbine',
  report: {
    length: 0.62,
    // Supersonic: the hardest, shortest crack of the four.
    wave: { gain: 1.9, width: 0.00026 },
    crack: { gain: 2.2, decay: 0.002, low: 2600, high: 14500, length: 0.025, attack: 0.00004 },
    body: { gain: 1.5, decay: 0.03, low: 200, high: 3200, length: 0.22, attack: 0.0002 },
    thump: { gain: 1.45, from: 185, to: 50, decay: 0.07 },
    blast: { gain: 0.26, decay: 0.12, low: 320, high: 2200, length: 0.5, at: 0.001, attack: 0.003 },
    action: [
      // Bolt carrier slamming back into the buffer, the spring ringing in
      // its tube, then the bolt locking up.
      { at: 0.011, gain: 0.16, partials: [[1650, 0.01, 1], [2750, 0.007, 0.7], [4300, 0.004, 0.4]] },
      { at: 0.016, gain: 0.05, partials: [[920, 0.05, 1], [1840, 0.03, 0.35]] },
      { at: 0.041, gain: 0.2, partials: [[2100, 0.007, 1], [3500, 0.005, 0.7], [5600, 0.003, 0.45]], scrape: 0.01 },
    ],
    peak: 0.95,
  },
  level: 1.3,
  vary: { pitch: 0.03, db: 1 },
  variants: 4,
  tail: 1.1,
  far: 0.7,
  slam: 0.75,
  casing: { kind: 'brassRifle', lands: [0.52, 0.66] },
}

export const GUNS: Record<GunId, GunSound> = { pistol, shotgun, revolver, carbine }

/** A gun id from another module, possibly one this table has not heard of
 * (a trench rifle, an officer's pistol): the closest family by name. */
export function gunFamily(id: unknown): GunId {
  if (typeof id !== 'string') return 'pistol'
  const key = id.toLowerCase()
  if ((GUN_IDS as readonly string[]).includes(key)) return key as GunId
  if (/shot|pump|scatter|gauge/.test(key)) return 'shotgun'
  if (/revol|wheel|cylinder|magnum/.test(key)) return 'revolver'
  if (/carb|rifle|smg|machine|mg\b|auto/.test(key)) return 'carbine'
  return 'pistol'
}

/** Report buffers kept for a gun. Phones keep at most three. */
export function variantCount(gun: GunSound, phone: boolean): number {
  return Math.max(2, phone ? Math.min(3, gun.variants) : gun.variants)
}

const dbGain = (db: number) => Math.pow(10, db / 20)

/** Playback rate and gain for one shot, from two uniform randoms. The level
 * only ever goes down from the profile's, so a lucky shot cannot clip. */
export function shotVariation(gun: GunSound, a: number, b: number): { rate: number; gain: number } {
  const u = Number.isFinite(a) ? Math.min(1, Math.max(0, a)) : 0.5
  const w = Number.isFinite(b) ? Math.min(1, Math.max(0, b)) : 0
  return { rate: 1 + (2 * u - 1) * gun.vary.pitch, gain: gun.level * dbGain(-gun.vary.db * w) }
}
