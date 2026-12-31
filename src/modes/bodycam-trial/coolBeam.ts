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

// More of the LED's warm phosphor shows away from the axis. Match the core's
// luminance before mixing so the reflector still controls the light falloff.
const shoulder = recolour(COOL_BEAM, [0.75, 0.79, 1])

/** The spotlight multiplies this linear RGB mask by the lamp colour. Use the
 * reflector's own falloff so the tint follows its slightly scalloped edge.
 * Alpha carries the turbulence for the haze and must stay byte-identical. */
export function tintReflector(source: Uint8Array) {
  const pixels = source.slice()
  const red = shoulder[0] / COOL_BEAM[0] - 1
  const green = shoulder[1] / COOL_BEAM[1] - 1
  const blue = shoulder[2] / COOL_BEAM[2] - 1
  for (let i = 0; i < pixels.length; i += 4) {
    const level = pixels[i]
    if (level !== pixels[i + 1] || level !== pixels[i + 2]) return // already coloured
    const t = Math.min(1, Math.max(0, (0.8 - level / 255) / 0.5))
    const amount = level * t * t * (3 - 2 * t)
    pixels[i] = Math.round(level + red * amount)
    pixels[i + 1] = Math.round(level + green * amount)
    pixels[i + 2] = Math.round(level + blue * amount)
  }
  return pixels
}
