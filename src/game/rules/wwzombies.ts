// WW2 zombie variants (zombie_ww_a / _b / _c) in the WW1 modes (Hold the Line, Last Stand, Massive Swarm): the roster,
// the fallback to the Rocketbox dead, and which of their embedded clips stands in for each clip the zombie AI plays.
// The AI, pathing, counts, damage, hit capsules, gore and sounds are untouched: the new bodies get the old clip names
// (character.ts clip aliases) and the old bone names (engine/rigmap.ts), and each clip's playback is rescaled so the
// feet match the same ground speed. Pure (no three): wwzombies.test.ts.
// Blighthold and the modern era never load these (only game.ts's Horde and MassBattle do).

/** Tim: the switch and the files. `?oldzombies` turns it off for a session. */
export const WW_ZOMBIES = {
  on: true,
  /** Listed in public/models/zombie_ww_roster.json ("variants") once the files are in public/models/. */
  ids: ['zombie_ww_a', 'zombie_ww_b', 'zombie_ww_c'] as readonly string[],
  roster: './models/zombie_ww_roster.json',
  /** The old shamblers / crowd dead, used in a slot whose variant is missing or fails to load (same order: _a → rb_zombie...). */
  fallback: ['rb_zombie', 'rb_zombie_2', 'rb_zombie_3'] as readonly string[],
  /** Playback rate limits after speed matching (a crawl at 2x looks like a seizure). */
  rate: [0.3, 2.5] as [number, number],
  /** Playback factor on the AI's 1.1x attack swing. Zombie_Attack's arms reach furthest 0.79 s in; the AI lands the blow
   *  0.38 s after the swing starts, so the clip runs 1.1 x 1.85 = 2x to meet it (the old punches peaked at 0.28 s as they were). */
  attackRate: 1.85,
}

/** The eight clips each variant's LOD0 carries (in place; root speeds in its .json `rootSpeeds`). */
export const WW_CLIPS = ['Zombie_Idle', 'Zombie_Shamble', 'Zombie_Run', 'Zombie_Lunge', 'Zombie_Attack', 'Zombie_HitReact', 'Zombie_Death', 'Zombie_Crawl'] as const
export type WwClip = (typeof WW_CLIPS)[number]

/** Zombie AI states (zombie.ts / waves.ts / reactions.ts) → the new clip. */
export const STATE_CLIP: Readonly<Record<string, WwClip>> = {
  idle: 'Zombie_Idle',
  shamble: 'Zombie_Shamble',
  walk: 'Zombie_Shamble',
  run: 'Zombie_Run',
  lunge: 'Zombie_Lunge',
  attack: 'Zombie_Attack',
  hit: 'Zombie_HitReact',
  death: 'Zombie_Death',
  crawl: 'Zombie_Crawl',
}

/**
 * Each clip name the AI asks for, its state, and the ground speed (m/s at rate 1) the AI's rate formula assumes for it
 * (engine/gait.ts GAIT; 0: not a moving clip). LayToIdle (the get-up) and the Brute's roar are left out on purpose:
 * without them the code falls back to its own tip-up, as it already does for any model missing them.
 */
export const OLD_CLIPS: Readonly<Record<string, { state: keyof typeof STATE_CLIP; speed: number }>> = {
  Idle_Loop: { state: 'idle', speed: 0 },
  Zombie_Idle_Loop: { state: 'idle', speed: 0 },
  Walk_Loop: { state: 'shamble', speed: 1.45 },
  Zombie_Walk_Fwd_Loop: { state: 'shamble', speed: 1.5 },
  Jog_Fwd_Loop: { state: 'run', speed: 3.4 },
  Sprint_Loop: { state: 'run', speed: 5.6 },
  Zombie_Scratch: { state: 'lunge', speed: 0 },
  Punch_Cross: { state: 'attack', speed: 0 },
  Melee_Hook: { state: 'attack', speed: 0 },
  Hit_Chest: { state: 'hit', speed: 0 },
  Death01: { state: 'death', speed: 0 },
  Hit_Knockback: { state: 'death', speed: 0 },
}

/** The clip a variant plays for one the AI asks for (null: not mapped, the AI's own fallback applies). */
export function wwClipFor(oldClip: string): WwClip | null {
  const o = OLD_CLIPS[oldClip]
  return o ? STATE_CLIP[o.state] : null
}

/**
 * Speed matching: the factor on the AI's own playback rate for `oldClip` so that the new clip's feet match the same
 * ground speed. The AI plays the old clip at v / oldSpeed; the new one wants v / rootSpeed: factor oldSpeed / rootSpeed.
 * 1 when either speed is unknown or the clip doesn't move; the attack has its own factor (WW_ZOMBIES.attackRate).
 */
export function rateScale(oldClip: string, rootSpeeds: Readonly<Record<string, number>> | undefined): number {
  const o = OLD_CLIPS[oldClip], n = wwClipFor(oldClip)
  if (n === 'Zombie_Attack') return WW_ZOMBIES.attackRate
  const s = n && rootSpeeds ? rootSpeeds[n] : 0
  return o && o.speed > 0 && s && s > 0 ? o.speed / s : 1
}

/** The crawl's playback rate for a ground speed `v` (the crawl clip is played directly, not through an old name). */
export function crawlRate(v: number, rootSpeeds: Readonly<Record<string, number>> | undefined, fallback = 1): number {
  const s = rootSpeeds?.Zombie_Crawl ?? 0
  return s > 0 ? clampRate(v / s) : fallback
}

export function clampRate(r: number): number {
  return Math.min(WW_ZOMBIES.rate[1], Math.max(WW_ZOMBIES.rate[0], r))
}

/** Old clip name → new clip name, for character.ts (clip aliases) and the rate scales for Body. */
export function clipAliases(rootSpeeds?: Readonly<Record<string, number>>): { clips: Record<string, string>; rate: Record<string, number> } {
  const clips: Record<string, string> = {}, rate: Record<string, number> = {}
  for (const k of Object.keys(OLD_CLIPS)) { clips[k] = wwClipFor(k)!; rate[k] = rateScale(k, rootSpeeds) }
  return { clips, rate }
}

/** Is this one of the WW2 variants? */
export function isWw(id: string): boolean {
  return WW_ZOMBIES.ids.includes(id)
}

/** The old model a variant's slot falls back to. */
export function fallbackFor(id: string): string {
  const i = WW_ZOMBIES.ids.indexOf(id)
  return WW_ZOMBIES.fallback[Math.max(0, i) % WW_ZOMBIES.fallback.length]
}

/**
 * The shambler roster (Hold the Line / Last Stand) or the crowd's dead (Massive Swarm): the variants listed as
 * available, or `old` unchanged when the switch is off or none is available.
 */
export function rosterFor(old: readonly string[], available: readonly string[], on = WW_ZOMBIES.on): string[] {
  const ww = on ? WW_ZOMBIES.ids.filter((id) => available.includes(id)) : []
  return ww.length ? [...ww] : [...old]
}

/** A random pick from the roster (`roll` in [0, 1)). */
export function pickVariant(roster: readonly string[], roll: number): string {
  return roster[Math.min(roster.length - 1, Math.floor(roll * roster.length))]
}

/** What the roster file says is available (anything malformed: none). */
export function parseRoster(json: unknown): string[] {
  const v = (json as { variants?: unknown })?.variants
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && isWw(x)) : []
}
