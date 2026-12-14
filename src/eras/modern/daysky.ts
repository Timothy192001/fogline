// Holdfast's sky through the day: a blue day sky, golden hour, sunset, the dark night (the look matched to the mood
// reference), dawn. Keyframes by game hour, blended smoothly, plus where the sun is. Looks only: what counts as
// night for the game (zombies, Nightrunners, sleep) is still the clock's (src/genre/clock.ts). Plain code, tested.

export type Rgb = [number, number, number]

/** One moment's look. Colours are display (sRGB) 0..1; intensities are the lights' own. */
export interface SkyKey {
  horizon: Rgb; mid: Rgb; zenith: Rgb; glow: Rgb; cloudLit: Rgb; cloudShade: Rgb
  cover: number; haze: number; stars: number
  sunColor: Rgb; sun: number
  hemiSky: Rgb; hemiGround: Rgb; hemi: number
  fog: Rgb
  /** 0 night .. 1 full day: lamps, the night light round you, fire haze and rim light follow it. */
  day: number
}

/** The day's keys apart from night, which is the stage's own tuned night (passed in). */
export const DAY_KEYS: Record<'dawn' | 'day' | 'golden' | 'dusk', SkyKey> = {
  dawn: {
    horizon: [0.78, 0.56, 0.48], mid: [0.46, 0.45, 0.55], zenith: [0.2, 0.26, 0.42], glow: [1.0, 0.62, 0.42],
    cloudLit: [0.96, 0.7, 0.6], cloudShade: [0.3, 0.3, 0.38], cover: 0.55, haze: 0.7, stars: 0.15,
    sunColor: [1.0, 0.76, 0.58], sun: 1.3, hemiSky: [0.55, 0.58, 0.7], hemiGround: [0.33, 0.28, 0.24], hemi: 1.2,
    fog: [0.5, 0.47, 0.5], day: 0.4,
  },
  day: {
    horizon: [0.72, 0.8, 0.88], mid: [0.5, 0.65, 0.84], zenith: [0.26, 0.44, 0.74], glow: [1.0, 0.94, 0.8],
    cloudLit: [1.0, 1.0, 0.98], cloudShade: [0.6, 0.64, 0.71], cover: 0.42, haze: 0.4, stars: 0,
    sunColor: [1.0, 0.95, 0.86], sun: 3.3, hemiSky: [0.72, 0.8, 0.9], hemiGround: [0.42, 0.37, 0.3], hemi: 1.55,
    fog: [0.64, 0.7, 0.76], day: 1,
  },
  golden: {
    horizon: [1.0, 0.64, 0.36], mid: [0.72, 0.6, 0.58], zenith: [0.3, 0.37, 0.56], glow: [1.0, 0.55, 0.24],
    cloudLit: [1.0, 0.7, 0.45], cloudShade: [0.42, 0.36, 0.4], cover: 0.5, haze: 0.6, stars: 0,
    sunColor: [1.0, 0.68, 0.4], sun: 2.6, hemiSky: [0.66, 0.6, 0.62], hemiGround: [0.4, 0.3, 0.22], hemi: 1.2,
    fog: [0.62, 0.5, 0.44], day: 0.8,
  },
  dusk: {
    horizon: [0.5, 0.26, 0.18], mid: [0.2, 0.16, 0.22], zenith: [0.06, 0.07, 0.13], glow: [0.85, 0.32, 0.12],
    cloudLit: [0.45, 0.24, 0.18], cloudShade: [0.08, 0.07, 0.1], cover: 0.6, haze: 0.8, stars: 0.3,
    sunColor: [1.0, 0.5, 0.3], sun: 0.9, hemiSky: [0.36, 0.34, 0.45], hemiGround: [0.2, 0.16, 0.14], hemi: 1.3,
    fog: [0.2, 0.15, 0.15], day: 0.25,
  },
}

/** Game hours of each key, in order round the clock (night at both ends). Gameplay night starts at 21:00. */
export const SKY_HOURS = { dawnStart: 4.8, dawn: 5.9, day: 7.6, dayEnd: 17.4, golden: 19.4, dusk: 20.6, night: 21.6 }

/** Sunrise and sunset (game hours) and the sun's highest point (degrees). */
export const SUN_PATH = { rise: 5.6, set: 20.9, peak: 48 }

const mixN = (a: number, b: number, k: number): number => a + (b - a) * k
const mix3 = (a: Rgb, b: Rgb, k: number): Rgb => [mixN(a[0], b[0], k), mixN(a[1], b[1], k), mixN(a[2], b[2], k)]

export function mixKey(a: SkyKey, b: SkyKey, k: number): SkyKey {
  const out = {} as Record<string, unknown>
  for (const f of Object.keys(a) as (keyof SkyKey)[]) {
    const x = a[f], y = b[f]
    out[f] = Array.isArray(x) ? mix3(x as Rgb, y as Rgb, k) : mixN(x as number, y as number, k)
  }
  return out as unknown as SkyKey
}

const ease = (k: number): number => k * k * (3 - 2 * k)

/** Settings > Daylight: the hour the sky shows at game hour `h`. The whole day and night are squeezed into the
 *  daylight hours (the sun crossing slowly from morning to late afternoon), so it is never dark; the swarms still
 *  come by the clock. */
export function dayLookHour(h: number): number {
  const H = SKY_HOURS, from = H.day + 0.3, to = H.dayEnd - 0.3
  return from + (to - from) * ((((h - H.day) % 24) + 24) % 24) / 24
}

/** The look at game hour `h` (0..24), with `night` the tuned night look. */
export function skyAt(h: number, night: SkyKey): SkyKey {
  const H = SKY_HOURS, K = DAY_KEYS
  h = ((h % 24) + 24) % 24
  const seg: [number, SkyKey, number, SkyKey][] = [
    [H.dawnStart, night, H.dawn, K.dawn], [H.dawn, K.dawn, H.day, K.day], [H.day, K.day, H.dayEnd, K.day],
    [H.dayEnd, K.day, H.golden, K.golden], [H.golden, K.golden, H.dusk, K.dusk], [H.dusk, K.dusk, H.night, night],
  ]
  for (const [h0, a, h1, b] of seg) if (h >= h0 && h < h1) return mixKey(a, b, ease((h - h0) / (h1 - h0)))
  return mixKey(night, night, 0)
}

/** The sun's elevation and compass bearing (degrees; bearing 90 = east = +x, 180 = south = +z) at game hour `h`. */
export function sunAt(h: number): { elevation: number; azimuth: number } {
  const S = SUN_PATH
  h = ((h % 24) + 24) % 24
  const k = (h - S.rise) / (S.set - S.rise) // 0 at sunrise, 1 at sunset; outside: below the horizon
  return { elevation: Math.sin(Math.PI * k) * S.peak, azimuth: 90 + 180 * k }
}
