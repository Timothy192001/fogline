// The camera's video encoder. Picture values are display values, 0 to 1.
// No three import, so node can test it. Read each frame, so it tunes live.
export const RECORDING = {
  // How much of the encoder's damage to show.
  strength: 0.85,
  // Coarseness of the coarsest detail in a block, and how fast it grows with
  // finer detail. Low contrast falls below one step, so shadows go first.
  luma: 0.045,
  lumaSlope: 0.13,
  chroma: 0.06,
  chromaSlope: 0.45,
  // The average of a block. Too coarse and dark walls turn into contours.
  mean: 0.03,
  // Fraction of a step rounded away on top of the usual half.
  dead: 0.12,
  // Anything in a block fainter than this is sensor grain. Let it through.
  grain: 0.012,
  // Turning faster than this (radians a second) starves the encoder of bits.
  calm: 1.2,
  frantic: 5.5,
  surge: 2.2, // extra coarseness at full load
  shot: 0.8, // load from one muzzle flash
  settle: 0.2, // seconds for the picture to clean up again, to 1/e
}

export const BLOCK = 8

/** Choose the sampling step at full resolution (roughly 450–900 lines).
 * Keep that step when a slow phone reduces its drawing buffer. Otherwise
 * crossing a halving threshold can quadruple the number of blocks. */
export function videoSize(width: number, height: number, fullHeight = height) {
  const shrink = 2 ** Math.max(0, Math.round(Math.log2(fullHeight / 640)))
  const blocks = (pixels: number) => BLOCK * Math.max(1, Math.ceil(pixels / shrink / BLOCK))
  return { width: blocks(width), height: blocks(height), shrink }
}

/** Orthonormal DCT-II. Row = frequency, column = sample. */
export function cosines(): Float32Array {
  const table = new Float32Array(BLOCK * BLOCK)
  for (let f = 0; f < BLOCK; f++) {
    for (let i = 0; i < BLOCK; i++) {
      table[f * BLOCK + i] = Math.sqrt((f ? 2 : 1) / BLOCK) * Math.cos(Math.PI * f * (i + 0.5) / BLOCK)
    }
  }
  return table
}

/** Luma and chroma step for each pair of frequencies, interleaved. */
export function steps(config = RECORDING): Float32Array {
  const table = new Float32Array(2 * BLOCK * BLOCK)
  for (let v = 0; v < BLOCK; v++) {
    for (let u = 0; u < BLOCK; u++) {
      const at = 2 * (v * BLOCK + u)
      const fine = Math.hypot(u, v)
      table[at] = fine ? config.luma * (1 + config.lumaSlope * fine) : config.mean
      table[at + 1] = fine ? config.chroma * (1 + config.chromaSlope * fine) : config.mean
    }
  }
  return table
}

/** Match `quantise` in modules/recording.ts. */
export function quantise(value: number, step: number, dead: number, grain: number): number {
  if (Math.abs(value) < grain) return value
  return Math.sign(value) * Math.floor(Math.abs(value) / step + 0.5 - dead) * step
}

/** Bits run short at once and come back slowly. `turned` is in radians. */
export function encoderLoad(load: number, turned: number, dt: number, config = RECORDING): number {
  if (dt <= 0) return load
  const t = Math.min(1, Math.max(0, (turned / dt - config.calm) / (config.frantic - config.calm)))
  return Math.max(t * t * (3 - 2 * t), load * Math.exp(-dt / config.settle))
}
