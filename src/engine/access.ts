// Accessibility (plan Step 92): the option tables, their defaults, reading old saved settings in, and how much
// the flashing lights are held back when "Reduce flashing" is on. Plain code: no three, no page.

export type TextSize = 'normal' | 'large' | 'largest'
export type ColourBlind = 'off' | 'shapes' | 'colours'

/** Tim: change these. How much bigger the on-screen text gets. */
export const TEXT_SIZE: Record<TextSize, number> = { normal: 1, large: 1.2, largest: 1.4 }

/** The Step 92 settings and where they start. */
export interface AccessSettings {
  /** Subtitles for call-outs, officer lines and key sounds (who is speaking, where a sound came from). */
  subtitles: boolean
  /** Hit markers and status icons: colour only (off), shapes too, or shapes and a colour-blind-safe palette. */
  colourBlind: ColourBlind
  textSize: TextSize
  /** 0 off .. 1 full (the old on/off Aim assist was 1 / 0). */
  aimAssistStrength: number
  /** 0 none .. 1 full camera shake. */
  shake: number
  filmGrain: boolean
  /** Flares, lightning, the Storm Coil, shell bursts and muzzle flashes: dimmer and gentler. */
  reduceFlashing: boolean
}

export const ACCESS_DEFAULTS: AccessSettings = {
  subtitles: false,
  colourBlind: 'off',
  textSize: 'normal',
  aimAssistStrength: 1,
  shake: 1,
  filmGrain: true,
  reduceFlashing: false,
}

/** The allowed values of each choice, and the range of each slider (bad saved values fall back to the default). */
export const ACCESS_CHOICES: Partial<Record<keyof AccessSettings, readonly string[]>> = {
  colourBlind: ['off', 'shapes', 'colours'],
  textSize: ['normal', 'large', 'largest'],
}
export const ACCESS_RANGES: Partial<Record<keyof AccessSettings, [number, number]>> = {
  aimAssistStrength: [0, 1],
  shake: [0, 1],
}

/**
 * Saved settings (any JSON) onto `defaults`: unknown keys are kept as they were (other modes' settings), the Step 92
 * keys are checked (wrong type, unknown choice: the default; numbers clamped), and the old Aim assist on/off becomes
 * a strength (off: 0).
 */
export function migrateSettings<T extends AccessSettings>(raw: unknown, defaults: T): T {
  const out = { ...defaults } as T & Record<string, unknown>
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  const r = raw as Record<string, unknown>
  Object.assign(out, r)
  for (const k of Object.keys(ACCESS_DEFAULTS) as (keyof AccessSettings)[]) {
    const v = r[k], d = defaults[k]
    const choices = ACCESS_CHOICES[k], range = ACCESS_RANGES[k]
    let ok: unknown = d
    if (typeof v === typeof d && v !== null) {
      if (choices) ok = choices.includes(v as string) ? v : d
      else if (range) ok = Number.isFinite(v) ? Math.min(range[1], Math.max(range[0], v as number)) : d
      else ok = v
    }
    ;(out as Record<string, unknown>)[k] = ok
  }
  if (r.aimAssistStrength === undefined && r.aimAssist === false) out.aimAssistStrength = 0
  delete (out as Record<string, unknown>).aimAssist
  return out
}

/** Tim: change these. With "Reduce flashing" on: how bright each flash may get (1 = as normal), and how gently. */
export const FLASH = {
  /** Lightning: the brightest it gets, and how fast it fades (per second; normal 3.5). No flicker. */
  lightning: 0.3,
  lightningFade: 1.4,
  /** A flare's light and glow, and no flicker. */
  flare: 0.55,
  /** The Storm Coil's arcs and light. No flicker. */
  coil: 0.35,
  /** Muzzle-flash light (yours, the squad's) and the flash sprite. */
  muzzle: 0.35,
  /** Shell bursts and grenades: the glow's peak, and the shortest time (s) it may take to light up. */
  shell: 0.45,
  shellRise: 0.12,
}

/** Colours for the hit markers and status levels. `colours`: safe for the common colour-blind kinds (Okabe-Ito). */
export const MARK_COLOURS = {
  normal: { hit: '#ffffff', kill: '#d42a1c', head: '#ff3020', st1: '#d8d2c0', st2: '#e0a640', st3: '#e0503a' },
  colours: { hit: '#ffffff', kill: '#e69f00', head: '#56b4e9', st1: '#d8d2c0', st2: '#f0e442', st3: '#e69f00' },
}

/** Status icons (Step 72) with colour-blind shapes on: a mark per level, besides the colour. */
export const STATUS_CUE: Record<1 | 2 | 3, string> = { 1: '·', 2: '!', 3: '!!' }

