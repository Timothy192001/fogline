// Time of day (MASTER_PLAN 3.1): the look of the sky, sun, fill light and fog for each preset.
// Pure data and maths (no Three.js), so it can be tested; game.ts turns a preset into lights,
// fog, the sky shader's colours and the sky-made environment map.

export type TimeOfDay = 'gold' | 'dawn' | 'dusk' | 'fogline' | 'blight' | 'trenchDay'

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
    // Night over the line (reference video: near-black green, light from fires, pale shapes in the gloom).
    // A cool moon behind thin cloud is the only soft fill; fires, lanterns and flares do the rest.
    name: 'Trench night',
    // moon behind the trench (+z) so the faces of whatever comes out of the dark are lit pale
    sunElevation: 28,
    sunAzimuth: 15,
    sunColor: 0xa9bed8, // graphics pass: a colder, stronger moon so the field reads against the warm fires
    // Realism Stage 1: readable night (walls, ground and silhouettes at 30-60 m on a phone): more cool sky fill and
    // moon, a lighter fog to stand dark shapes against, a touch more exposure. Fires stay warm against it.
    sunIntensity: 4.9,
    hemiSky: 0x56698a,
    hemiGround: 0x2c251e,
    hemiIntensity: 3.1,
    envIntensity: 0.4,
    fogColor: 0x2b3331,
    fogNear: 20,
    fogFar: 140,
    exposure: 1.34,
    horizon: [0.12, 0.135, 0.14],
    mid: [0.06, 0.07, 0.072],
    zenith: [0.025, 0.03, 0.036],
    glow: [0.3, 0.33, 0.38],
    cloudLit: [0.2, 0.215, 0.24],
    cloudShade: [0.045, 0.05, 0.058],
    cloudCover: 0.8,
    haze: 1.0,
  },
  // Settings > Daylight: a grey overcast day over the line instead of the night, mist still lying in the shell holes.
  trenchDay: {
    name: 'Overcast day',
    sunElevation: 38,
    sunAzimuth: 15,
    sunColor: 0xf0e8dc,
    sunIntensity: 2.7,
    hemiSky: 0xb9c2cc,
    hemiGround: 0x5e5446,
    hemiIntensity: 1.25,
    envIntensity: 0.85,
    fogColor: 0x9da3a2,
    fogNear: 70,
    fogFar: 320,
    exposure: 1.0,
    horizon: [0.7, 0.71, 0.7],
    mid: [0.58, 0.6, 0.63],
    zenith: [0.44, 0.48, 0.55],
    glow: [0.85, 0.83, 0.78],
    cloudLit: [0.86, 0.86, 0.84],
    cloudShade: [0.52, 0.53, 0.56],
    cloudCover: 0.8,
    haze: 0.35,
  },
  // Blighthold (BLIGHTHOLD_MASTER_PLAN Step 15): a low winter moon behind Thornwick (+z), so the dead walking
  // in from the northern fields (-z) are lit pale on the front; blue-black river fog. Used only by src/blight.
  blight: {
    name: 'Winter moon over Thornwick',
    sunElevation: 22,
    sunAzimuth: 10,
    sunColor: 0x9fb3d9,
    sunIntensity: 2.4,
    hemiSky: 0x33415c,
    hemiGround: 0x17130f,
    hemiIntensity: 1.3,
    envIntensity: 0.2,
    fogColor: 0x161b24,
    fogNear: 15,
    fogFar: 120,
    exposure: 1.2,
    horizon: [0.09, 0.105, 0.13],
    mid: [0.045, 0.055, 0.075],
    zenith: [0.015, 0.02, 0.035],
    glow: [0.25, 0.28, 0.34],
    cloudLit: [0.12, 0.13, 0.16],
    cloudShade: [0.03, 0.035, 0.045],
    cloudCover: 0.55,
    haze: 0.9,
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
