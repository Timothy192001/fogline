// Player settings, saved on the device (localStorage). New for Fogline; the shape follows
// Elemental Bastions' settings (quality presets, volumes, look sensitivity) minus everything samurai.

export type Quality = 'auto' | 'low' | 'medium' | 'high'
export type Gore = 'full' | 'reduced' | 'off'
export type View = 'shoulder' | 'first'

export interface Settings {
  quality: Quality
  gore: Gore
  /** Over the shoulder or first person (?fp in the address still starts in first person). */
  view: View
  /** Look speed multiplier (mouse, finger drag, right stick). */
  sensitivity: number
  /** ...times this while aiming (Step 14). */
  aimSensitivity: number
  /** ...times this for finger drags / the right stick (Step 14). */
  touchSensitivity: number
  padSensitivity: number
  /** Over-the-shoulder camera on the left shoulder (Step 14). */
  leftShoulder: boolean
  /** Light pull toward zombies while aiming (phones / controllers). */
  autoFire: boolean
  aimAssist: boolean
  invertY: boolean
  /** Desktop key changes (action → key code); missing actions use the defaults in keymap.ts (Step 17). */
  keys: Record<string, string>
  /** Phone: movement stick on the right, buttons on the left (Step 17). */
  stickRight: boolean
  /** Phone button size. */
  buttonSize: 'small' | 'normal' | 'large'
  /** Short vibrations on phones / rumble on controllers (Step 17). */
  haptics: boolean
  rain: boolean
  /** Hold the Line: bites give Trench Rot (Step 69; always on in Last Stand). */
  trenchRot: boolean
  /** Step 78: bitten squad men can turn in Hold the Line (always on in Last Stand). */
  turnedMen: boolean
  showFps: boolean
  /** Every mode by day instead of at night (Fogline, Holdfast, Blighthold; from the next game). */
  daylight: boolean
  /** Realism Stage 1: lifts the night on a dim screen (1 = as designed; scales exposure in both modes). */
  brightness: number
  masterVolume: number
  sfxVolume: number
  voiceVolume: number
  musicVolume: number
  ambienceVolume: number
}

export const DEFAULTS: Settings = {
  quality: 'auto',
  gore: 'full',
  view: 'shoulder',
  sensitivity: 1,
  aimSensitivity: 0.7,
  touchSensitivity: 1,
  padSensitivity: 1,
  leftShoulder: false,
  autoFire: false,
  aimAssist: true,
  invertY: false,
  keys: {},
  stickRight: false,
  buttonSize: 'normal',
  haptics: true,
  rain: true,
  trenchRot: true,
  turnedMen: false,
  showFps: false,
  daylight: false,
  brightness: 1,
  masterVolume: 0.9,
  sfxVolume: 1,
  voiceVolume: 1,
  musicVolume: 0.6,
  ambienceVolume: 0.8,
}

const KEY = 'fogline.settings.v1'
type Listener = (s: Settings) => void
const listeners: Listener[] = []

function load(): Settings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null
    if (raw) return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) }
  } catch {
    /* private mode or bad JSON: use defaults */
  }
  return { ...DEFAULTS }
}

export const settings: Settings = load()

// Swarm lasts until the page reloads. Keep the menu and T in sync without
// overwriting the player's preferred view for other modes when settings save.
let savedView: View | undefined
export function startFirstPersonSession(): void {
  savedView ??= settings.view
  settings.view = 'first'
}

/** Change some settings, save them and tell everyone listening. */
export function updateSettings(patch: Partial<Settings>): void {
  Object.assign(settings, patch)
  try {
    localStorage.setItem(KEY, JSON.stringify(savedView ? { ...settings, view: savedView } : settings))
  } catch {
    /* ignore */
  }
  for (const l of listeners) l(settings)
}

export function onSettings(l: Listener): void {
  listeners.push(l)
}

/** Read a saved value. Game sites run the game inside their own page; some browsers block saving
 *  there, so reading or writing can throw. Then nothing is remembered, but the game still runs. */
export function getStored(key: string): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}
export function setStored(key: string, value: string): void {
  try { localStorage.setItem(key, value) } catch { /* blocked: forget it */ }
}

/** Exposure multiplier from Settings > Brightness. Dark tones lift more than highlights (the tone mapper rolls the
 *  fires off), so the night stays a night. Clamped so a bad saved value can't blind or black out the screen. */
export function brightnessGain(s: Settings = settings): number {
  const b = Number.isFinite(s.brightness) ? s.brightness : 1
  return Math.min(2, Math.max(0.5, b))
}
