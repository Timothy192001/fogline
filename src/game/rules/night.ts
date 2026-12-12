// Last Stand's night (plan Step 57): dusk, deep night, the small hours, dawn; the light through them; the weather.
// Plain code: no three, no page (the sky presets in engine/sky.ts are plain data too), so it can be tested.
import { SKIES, type SkyLook } from '../../engine/sky.ts'
import { CAMPAIGN } from './campaign.ts'

export type Phase = 'dusk' | 'night' | 'smallHours' | 'dawn'
export type Weather = 'clear' | 'rain' | 'fog' | 'storm'

/** Tim: change these. */
export const NIGHT = {
  /** Where each phase starts (share of the night); dawn takes the last `CAMPAIGN.dawnSec` seconds. */
  phases: { night: 0.14, smallHours: 0.55 },
  /** Phase names for the HUD. */
  names: { dusk: 'Dusk', night: 'Night', smallHours: 'The small hours', dawn: 'Dawn' } as Record<Phase, string>,
  /** How long dusk takes to fade into night, and night into the small hours (share of the night). */
  blend: { dusk: 0.1, small: 0.12 },
  /** How much the small hours darken the night look (0..1: light and fog colour scaled down by this much). */
  smallHoursDark: 0.35,
  /** In the dawn phase, zombies still out in no-man's-land turn and walk back into the fog. */
  retreatPace: 0.8,
}

/** Each night's weather: how likely, and what it does. Tim: change these. */
export const WEATHER: Record<Weather, {
  name: string
  odds: number
  /** Rain falls (if Settings > Rain is on) and its bed's loudness (1 = Hold the Line's). */
  rain: number
  /** Fog density x this. */
  fog: number
  /** How far zombies can see you x this (heavy fog: down). */
  sight: number
  /** How far your footsteps carry x this (rain hides them). */
  steps: number
  /** Mud wear on guns x this (Step 73 reads it). */
  wear: number
  /** Lightning: seconds between flashes [min, max], or null. */
  lightning: [number, number] | null
  line: string
}> = {
  clear: { name: 'Clear', odds: 0.3, rain: 0, fog: 0.8, sight: 1, steps: 1, wear: 1, lightning: null, line: 'A clear night. They will see you coming, and you them' },
  rain: { name: 'Rain', odds: 0.3, rain: 1.5, fog: 1, sight: 0.9, steps: 0.6, wear: 1.5, lightning: null, line: 'Rain all night: it hides your footsteps, and fouls the guns' },
  fog: { name: 'Heavy fog', odds: 0.25, rain: 0, fog: 1.7, sight: 0.6, steps: 1, wear: 1.2, lightning: null, line: 'Thick fog: they will be on the wire before you see them' },
  storm: { name: 'Storm', odds: 0.15, rain: 1.9, fog: 1.1, sight: 0.85, steps: 0.5, wear: 1.8, lightning: [6, 18], line: 'A storm: lightning lights the field' },
}

export const WEATHERS = Object.keys(WEATHER) as Weather[]

/** Roll a night's weather (`roll` 0..1). The first night is always clear. */
export function rollWeather(roll: number, night = 2): Weather {
  if (night <= 1) return 'clear'
  let total = 0
  for (const w of WEATHERS) total += WEATHER[w].odds
  let r = roll * total
  for (const w of WEATHERS) { r -= WEATHER[w].odds; if (r < 0) return w }
  return WEATHERS[WEATHERS.length - 1]
}

/** The phase at t seconds into the night. */
export function phaseAt(t: number): Phase {
  const T = CAMPAIGN.nightSec
  if (t >= T - CAMPAIGN.dawnSec) return 'dawn'
  const f = t / T
  if (f < NIGHT.phases.night) return 'dusk'
  if (f < NIGHT.phases.smallHours) return 'night'
  return 'smallHours'
}

/** Dusk in the line: the last dull red light under the cloud deck, darker than the open-field dusk preset. */
export const STAND_DUSK: SkyLook = {
  ...SKIES.fogline,
  name: 'Last Stand dusk',
  sunColor: 0xc98a6a, sunIntensity: 2.6,
  hemiSky: 0x6e6a74, hemiGround: 0x3a2e26, hemiIntensity: 2.6, envIntensity: 0.4,
  fogColor: 0x4a4440, exposure: 1.3,
  horizon: [0.36, 0.26, 0.22], mid: [0.2, 0.18, 0.2], zenith: [0.08, 0.08, 0.1],
  glow: [0.6, 0.32, 0.2], cloudLit: [0.4, 0.28, 0.24], cloudShade: [0.12, 0.11, 0.12],
}

/** Dawn in the line (Step 57; Step 96 made it a low warm light): the sun just under the cloud deck, a warm band on
 *  the horizon, the fog going a warm grey as it lifts. Still dim: it's barely morning. */
export const STAND_DAWN: SkyLook = {
  ...SKIES.fogline,
  name: 'Last Stand dawn',
  sunColor: 0xd6a486, sunIntensity: 3.4,
  hemiSky: 0x8a8480, hemiGround: 0x44362a, hemiIntensity: 3.0, envIntensity: 0.55,
  fogColor: 0x746a5e, exposure: 1.35,
  horizon: [0.66, 0.46, 0.33], mid: [0.36, 0.33, 0.34], zenith: [0.16, 0.17, 0.21],
  glow: [0.95, 0.6, 0.36], cloudLit: [0.66, 0.5, 0.4], cloudShade: [0.22, 0.2, 0.21],
  haze: 0.9,
}

/** The look for the night itself (Hold the Line's). */
export const STAND_NIGHT: SkyLook = SKIES.fogline

const mixHex = (a: number, b: number, k: number): number => {
  const ch = (h: number, s: number) => (h >> s) & 255
  const m = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * k)
  return (m(16) << 16) | (m(8) << 8) | m(0)
}
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const mix3 = (a: [number, number, number], b: [number, number, number], k: number): [number, number, number] => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)]
const scaleHex = (h: number, s: number): number => mixHex(0, h, s)

/** Two looks blended (k = 0: a, 1: b). */
export function mixLook(a: SkyLook, b: SkyLook, k: number): SkyLook {
  k = Math.min(1, Math.max(0, k))
  return {
    ...a,
    name: k < 0.5 ? a.name : b.name,
    sunElevation: mix(a.sunElevation, b.sunElevation, k), sunAzimuth: mix(a.sunAzimuth, b.sunAzimuth, k),
    sunColor: mixHex(a.sunColor, b.sunColor, k), sunIntensity: mix(a.sunIntensity, b.sunIntensity, k),
    hemiSky: mixHex(a.hemiSky, b.hemiSky, k), hemiGround: mixHex(a.hemiGround, b.hemiGround, k),
    hemiIntensity: mix(a.hemiIntensity, b.hemiIntensity, k), envIntensity: mix(a.envIntensity, b.envIntensity, k),
    fogColor: mixHex(a.fogColor, b.fogColor, k), fogNear: mix(a.fogNear, b.fogNear, k), fogFar: mix(a.fogFar, b.fogFar, k),
    exposure: mix(a.exposure, b.exposure, k),
    horizon: mix3(a.horizon, b.horizon, k), mid: mix3(a.mid, b.mid, k), zenith: mix3(a.zenith, b.zenith, k),
    glow: mix3(a.glow, b.glow, k), cloudLit: mix3(a.cloudLit, b.cloudLit, k), cloudShade: mix3(a.cloudShade, b.cloudShade, k),
    cloudCover: mix(a.cloudCover, b.cloudCover, k), haze: mix(a.haze, b.haze, k),
  }
}

const smooth = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k) }

/** How far the small hours have darkened the night (0..1) at t. */
export function smallHoursK(t: number): number {
  const f = t / CAMPAIGN.nightSec
  return smooth((f - NIGHT.phases.smallHours) / NIGHT.blend.small)
}

/** The look at t seconds into the night: dusk fading to night, darker in the small hours, dawn coming up at the end.
 *  Changes smoothly (no jumps) all the way through. */
export function lookAt(t: number): SkyLook {
  const T = CAMPAIGN.nightSec, f = t / T
  const duskK = smooth((f - (NIGHT.phases.night - NIGHT.blend.dusk / 2)) / NIGHT.blend.dusk) // 0 at dusk, 1 into the night
  let look = mixLook(STAND_DUSK, STAND_NIGHT, duskK)
  const d = smallHoursK(t) * NIGHT.smallHoursDark
  if (d > 0) {
    look = { ...look, sunIntensity: look.sunIntensity * (1 - d), hemiIntensity: look.hemiIntensity * (1 - d * 0.8), fogColor: scaleHex(look.fogColor, 1 - d * 0.6), horizon: mix3(look.horizon, [0, 0, 0], d * 0.5), mid: mix3(look.mid, [0, 0, 0], d * 0.5) }
  }
  const dawnK = smooth((t - (T - CAMPAIGN.dawnSec)) / CAMPAIGN.dawnSec)
  return dawnK > 0 ? mixLook(look, STAND_DAWN, dawnK) : look
}
