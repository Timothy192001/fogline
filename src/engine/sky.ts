// Time of day (MASTER_PLAN 3.1): the look of the sky, sun, fill light and fog for each preset.
// Pure data and maths (no Three.js), so it can be tested; game.ts turns a preset into lights,
// fog, the sky shader's colours and the sky-made environment map.

export type TimeOfDay = 'gold' | 'dawn' | 'dusk' | 'fogline'

/** The default (Tim can change it: see "Decisions Tim can change" in MASTER_PLAN.md). */
export const DEFAULT_TIME: TimeOfDay = 'fogline'

type RGB = [number, number, number]

export interface SkyLook {
  name: string
  // Sun height above the horizon and compass direction (degrees; azimuth 0 = +z, 90 = +x).
  sunElevation: number
  sunAzimuth: number
  sunColor: number
  sunIntensity: number
  // Fill from the sky above / the ground below (hemisphere light) and how strong the sky-made
  // environment map lights things.
  hemiSky: number
  hemiGround: number
  hemiIntensity: number
  envIntensity: number
  // Distance fog (colour, start, end in metres). Pushed back about 60% on 10 Dec (Tim: "the map is too foggy").
  fogColor: number
  fogNear: number
  fogFar: number
  exposure: number
  // Sky shader colours (display values, 0..1): horizon, middle and top of the sky, the glow
  // around the sun, the sunlit and shaded side of the clouds, and how cloudy (0..1).
  horizon: RGB
  mid: RGB
  zenith: RGB
  glow: RGB
  cloudLit: RGB
  cloudShade: RGB
  cloudCover: number
  // Low mist along the horizon (0..1).
  haze: number
}

export const SKIES: Record<TimeOfDay, SkyLook> = {
  // Late afternoon gold: a warm low sun, blue overhead turning amber at the horizon, soft clouds
  // lit gold on the sun side, long warm shadows.
  gold: {
    name: 'Late afternoon gold',
    sunElevation: 17,
    sunAzimuth: 65,
    sunColor: 0xffc58a,
    sunIntensity: 3.6,
    hemiSky: 0xbcd0e6,
    hemiGround: 0x8f6a44,
    hemiIntensity: 0.55,
    envIntensity: 0.8,
    fogColor: 0xd8b98c,
    fogNear: 120,
    fogFar: 520,
    exposure: 1.05,
    horizon: [1.0, 0.74, 0.46],
    mid: [0.74, 0.77, 0.82],
    zenith: [0.33, 0.52, 0.8],
    glow: [0.9, 0.5, 0.22],
    cloudLit: [1.0, 0.85, 0.64],
    cloudShade: [0.66, 0.66, 0.74],
    cloudCover: 0.45,
    haze: 0.12,
  },
  // Dawn mist: a pale sun just over the hills on the other side, pink-gold horizon, thick low mist.
  dawn: {
    name: 'Dawn mist',
    sunElevation: 9,
    sunAzimuth: -115,
    sunColor: 0xffd2b0,
    sunIntensity: 2.4,
    hemiSky: 0xc4cfe0,
    hemiGround: 0x7d7262,
    hemiIntensity: 0.7,
    envIntensity: 0.85,
    fogColor: 0xd9d6d6,
    fogNear: 75,
    fogFar: 400,
    exposure: 1.05,
    horizon: [0.97, 0.8, 0.74],
    mid: [0.8, 0.8, 0.86],
    zenith: [0.5, 0.62, 0.8],
    glow: [1.0, 0.76, 0.6],
    cloudLit: [1.0, 0.86, 0.8],
    cloudShade: [0.72, 0.72, 0.8],
    cloudCover: 0.3,
    haze: 0.3,
  },
  // Overcast dusk: a heavy cloud deck, the last red light under it, soft and moody.
  dusk: {
    name: 'Overcast dusk',
    sunElevation: 5,
    sunAzimuth: 80,
    sunColor: 0xff9466,
    sunIntensity: 1.3,
    hemiSky: 0x8f97ad,
    hemiGround: 0x5a4a40,
    hemiIntensity: 0.9,
    envIntensity: 0.9,
    fogColor: 0x8e7f82,
    fogNear: 80,
    fogFar: 410,
    exposure: 1.3,
    horizon: [0.88, 0.6, 0.48],
    mid: [0.55, 0.55, 0.62],
    zenith: [0.28, 0.32, 0.44],
    glow: [1.0, 0.5, 0.3],
    cloudLit: [0.95, 0.6, 0.45],
    cloudShade: [0.38, 0.38, 0.46],
    cloudCover: 0.85,
    haze: 0.33,
  },
  // Fogline (reference/STYLE_GUIDE.md): late overcast dusk over the trenches. A grey-green cloud deck,
  // the sun a dull smear low in the west behind it, very soft shadows, fog the colour of wet ash.
  fogline: {
    name: 'Trench dusk',
    sunElevation: 9,
    sunAzimuth: 250,
    sunColor: 0xc2b4a0,
    sunIntensity: 1.7,
    hemiSky: 0x9aa3aa,
    hemiGround: 0x4a3f33,
    hemiIntensity: 1.9,
    envIntensity: 0.6,
    fogColor: 0x6b706a,
    fogNear: 20,
    fogFar: 140,
    exposure: 1.2,
    horizon: [0.42, 0.44, 0.415],
    mid: [0.27, 0.29, 0.3],
    zenith: [0.15, 0.17, 0.19],
    glow: [0.62, 0.52, 0.42],
    cloudLit: [0.44, 0.43, 0.41],
    cloudShade: [0.2, 0.21, 0.22],
    cloudCover: 0.95,
    haze: 1.0,
  },
}

/** Unit vector from the ground toward the sun. */
export function sunDirection(look: SkyLook): [number, number, number] {
  const e = (look.sunElevation * Math.PI) / 180
  const a = (look.sunAzimuth * Math.PI) / 180
  return [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)]
}

/** How long a shadow is compared with the height of what casts it, on flat ground. */
export function shadowLength(look: SkyLook): number {
  return 1 / Math.tan((look.sunElevation * Math.PI) / 180)
}

export function isTimeOfDay(v: unknown): v is TimeOfDay {
  return v === 'gold' || v === 'dawn' || v === 'dusk' || v === 'fogline'
}
