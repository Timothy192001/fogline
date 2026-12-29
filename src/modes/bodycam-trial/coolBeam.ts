// A cold white LED. The camera is balanced for the hall's tungsten lamps, so
// its own light records blue. The hue has to be stronger than it looks here:
// the plaster is yellow, and the grade in postfx.ts then takes out nearly half
// the colour and leans what is left towards olive. Linear RGB. No three
// import, so node can test it.
export type RGB = readonly [number, number, number]

export const COOL_BEAM: RGB = [0.48, 0.61, 1]

export const luminance = ([r, g, b]: RGB) => 0.2126 * r + 0.7152 * g + 0.0722 * b

/** The hue at the brightness of the light it replaces. A channel may pass 1. */
export function recolour(from: RGB, hue: RGB = COOL_BEAM): RGB {
  const k = luminance(from) / luminance(hue)
  return [hue[0] * k, hue[1] * k, hue[2] * k]
}
