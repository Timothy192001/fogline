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
  // Damage fainter than this is only sensor grain moving. Let the grain through.
  grain: 0.012,
  // Seconds between whole pictures. In between the encoder only sends what has
  // changed by most of a step, so dark walls hold still and keep faint remains
  // of what crossed them, until the next whole picture wipes them clean.
  whole: 2,
  // Load from sending one. It arrives a little rough, then sharpens.
  refresh: 0.35,
  // Turning faster than this (radians a second) starves the encoder of bits.
  calm: 1.2,
  frantic: 5.5,
  surge: 2.2, // extra coarseness at full load
  shot: 0.8, // load from one muzzle flash
  settle: 0.2, // seconds for the picture to clean up again, to 1/e
}

export const BLOCK = 8

/** Encode at 450 to 900 lines or so whatever the screen, so blocks keep their
 * size. Halving lands each sample between pixels, where filtering averages. */
export function videoSize(width: number, height: number) {
  const shrink = 2 ** Math.max(0, Math.round(Math.log2(height / 640)))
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
export function quantise(value: number, step: number, dead: number): number {
  return Math.sign(value) * Math.floor(Math.abs(value) / step + 0.5 - dead) * step
}

/** What the recording holds of one frequency after another frame. Only a big
 * enough change from what it already held gets sent. A whole picture forgets
 * the past. Either way the error stays under (0.5 + dead) of a step. */
export function hold(held: number, value: number, whole: boolean, step: number, dead: number): number {
  const from = whole ? 0 : held
  return from + quantise(value - from, step, dead)
}

/** True on the frames that send a whole picture, however long a frame takes. */
export function wholeDue(before: number, now: number, config = RECORDING): boolean {
  return Math.floor(now / config.whole) > Math.floor(before / config.whole)
}

/** Bits run short at once and come back slowly. `turned` is in radians. */
export function encoderLoad(load: number, turned: number, dt: number, config = RECORDING): number {
  if (dt <= 0) return load
  const t = Math.min(1, Math.max(0, (turned / dt - config.calm) / (config.frantic - config.calm)))
  return Math.max(t * t * (3 - 2 * t), load * Math.exp(-dt / config.settle))
}
