// Noise from a small sensor straining in the dark. Every pixel carries a little
// read noise, plus shot noise that grows with the square root of its light. The
// encoding for the screen then stretches the shadows, so dim plaster boils
// while a lamp stays clean. No three import, so node can test it.
export const SENSOR = {
  // Both in linear light, after exposure and before the tone curve.
  read: 0.0011, // standard deviation in the dark
  shot: 0.00065, // variance added per unit of light
  // Shares of the noise: fine grain in brightness, fine colour speckle, and the
  // coloured blotches a camera's own noise reduction leaves behind.
  luma: 0.9,
  speckle: 0.3,
  blotch: 0.4,
  // The sensor's rows, and how many of them a blotch spans. Grain keeps its size
  // in the picture on a sharper screen, where single pixels would vanish.
  rows: 720,
  blotchRows: 5,
  // The camera's own frame rate. Faster screens would average the noise away.
  rate: 30,
}

export const NOISE_SIZE = 256

/** A tile of normal noise in RGBA, softened by the sensor's colour filter. One
 * standard deviation is NOISE_UNIT bytes about the middle of the range. */
export const NOISE_UNIT = 36
export function noiseTile(size = NOISE_SIZE, seed = 0x2f6e2b1): Uint8Array<ArrayBuffer> {
  let a = seed
  const random = () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), a | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const count = size * size, tile = new Uint8Array(4 * count), raw = new Float32Array(count)
  for (let channel = 0; channel < 4; channel++) {
    for (let i = 0; i < count; i++) raw[i] = Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())
    // Wrapping keeps the seams out of the picture.
    const at = (x: number, y: number) => raw[((y + size) % size) * size + (x + size) % size]
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const soft = at(x, y) + SOFT * (at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1))
        const value = soft / Math.sqrt(1 + 4 * SOFT * SOFT)
        tile[4 * (y * size + x) + channel] = Math.min(255, Math.max(0, Math.round(127.5 + NOISE_UNIT * value)))
      }
    }
  }
  return tile
}
const SOFT = 0.35

/** Standard deviation of a pixel's noise in linear light. Match the finish shader. */
export function noiseLevel(light: number, config = SENSOR): number {
  return Math.sqrt(config.read ** 2 + config.shot * Math.max(0, light))
}

/** Screen pixels to one sensor row. Never finer than the screen can show. */
export function grainPixels(height: number, rows = SENSOR.rows): number {
  return Math.max(1, height / rows)
}

/** Which video frame is showing, and where its noise starts in the tile. The two
 * steps are irrational and far from a half, so no frame looks like the last. Whole
 * texels only: filtering between them would soften some frames more than others. */
export function noiseOffset(seconds: number, rate = SENSOR.rate): [number, number] {
  const frame = Math.floor(seconds * rate) % 65536
  const texel = (step: number) => Math.floor((frame * step) % 1 * NOISE_SIZE) / NOISE_SIZE
  return [texel(0.7548776662), texel(0.5698402910)]
}

/** `sensorNoise()` gives unscaled noise for each colour. `noiseGrain` is the pixels
 * to a grain and to a blotch, `noiseMix` the three shares. */
export const sensorNoise = /* glsl */ `
  uniform sampler2D tNoise;
  uniform vec2 noiseOffset, noiseGrain;
  uniform vec3 noiseMix;
  uniform float readNoise, shotNoise;
  vec3 sensorNoise() {
    const float unit = 255.0 / ${NOISE_UNIT.toFixed(1)};
    vec2 p = gl_FragCoord.xy / ${NOISE_SIZE.toFixed(1)};
    vec4 fine = (texture2D(tNoise, p / noiseGrain.x + noiseOffset) - 0.5) * unit;
    vec3 wide = (texture2D(tNoise, p / noiseGrain.y + noiseOffset.yx).rgb - 0.5) * unit;
    // Blotches shift the colour and leave the brightness alone.
    wide -= dot(wide, vec3(0.2126, 0.7152, 0.0722));
    return noiseMix.x * fine.a + noiseMix.y * fine.rgb + noiseMix.z * wide;
  }
`
