// Where a wet floor tile finds its reflection while the rolling shutter leans
// the picture. Column-major 4x4 matrices, as Three keeps them. No three
// import, so node can test it.
//
// modules/puddles.ts draws the hall upside down from under the floor, posed
// from the camera as it stands at its own turn in the frame. The floor's
// shader then looks that image up by where each of its own points lands on
// the screen. modules/rollingShutter.ts runs later and skews the camera for
// the main draw alone, so "where it lands" no longer means the same thing in
// both pictures: on a fast pan the reflection of a post slides off its foot.
// The cure is to look the image up with the pose and lens it was drawn with.

type Matrix = ArrayLike<number>

export const PUDDLE_SHUTTER = {
  /** Largest gap from "no skew" still treated as none, per matrix entry.
   * Far under a pixel: the shutter's own threshold is 1e-4 of lean. */
  still: 1e-7,
  /** The floor's own line, written by asylumMaterials.ts, and its stand-in. */
  varying: 'varying vec3 vMirror;',
  anchor: 'vMirror = gl_Position.xyw;',
  uniform: 'mirrorSeen',
} as const

/** a · b */
export function multiply(a: Matrix, b: Matrix): number[] {
  const out = new Array<number>(16)
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      out[column * 4 + row] = a[row] * b[column * 4] + a[row + 4] * b[column * 4 + 1]
        + a[row + 8] * b[column * 4 + 2] + a[row + 12] * b[column * 4 + 3]
    }
  }
  return out
}

/** General inverse (the skewed camera is not rigid). Null if it has none. */
export function invert(m: Matrix): number[] | null {
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = Array.from(m)
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10
  const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12
  const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30
  const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32
  const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null
  const k = 1 / det
  return [
    (a11 * b11 - a12 * b10 + a13 * b09) * k,
    (a02 * b10 - a01 * b11 - a03 * b09) * k,
    (a31 * b05 - a32 * b04 + a33 * b03) * k,
    (a22 * b04 - a21 * b05 - a23 * b03) * k,
    (a12 * b08 - a10 * b11 - a13 * b07) * k,
    (a00 * b11 - a02 * b08 + a03 * b07) * k,
    (a32 * b02 - a30 * b05 - a33 * b01) * k,
    (a20 * b05 - a22 * b02 + a23 * b01) * k,
    (a10 * b10 - a11 * b08 + a13 * b06) * k,
    (a01 * b08 - a00 * b10 - a03 * b06) * k,
    (a30 * b04 - a31 * b02 + a33 * b00) * k,
    (a21 * b02 - a20 * b04 - a23 * b00) * k,
    (a11 * b07 - a10 * b09 - a12 * b06) * k,
    (a00 * b09 - a01 * b07 + a02 * b06) * k,
    (a31 * b01 - a30 * b03 - a32 * b00) * k,
    (a20 * b03 - a21 * b01 + a22 * b00) * k,
  ]
}

/** Largest entry of |a - b|. */
export function apart(a: Matrix, b: Matrix): number {
  let most = 0
  for (let i = 0; i < 16; i++) most = Math.max(most, Math.abs(a[i] - b[i]))
  return most
}

/** The camera as the mirror image was drawn from it: its world matrix and lens. */
export interface Pose { world: Matrix; projection: Matrix }

/**
 * What the floor multiplies its drawn view-space position by to find its
 * reflection, in place of the drawn projection: the drawn camera's space goes
 * back out to the world and into the clip space of the pose the mirror was
 * drawn from. The floor's own vertical flip and ripple offsets then apply to
 * that as they always have.
 *
 * Where nothing has moved between the two (no skew, no resize) this returns
 * the drawn projection itself, entry for entry, so the floor gives the very
 * numbers it always did. It does the same, rather than guess, if the mirror's
 * pose can't be inverted.
 */
export function mirrorSeen(mirror: Pose, drawn: Pose): number[] {
  const unseen = invert(mirror.world)
  if (unseen) {
    const lens = apart(mirror.projection, drawn.projection) > PUDDLE_SHUTTER.still
    const back = multiply(unseen, drawn.world)
    if (lens || apart(back, IDENTITY) > PUDDLE_SHUTTER.still) {
      const seen = multiply(mirror.projection, back)
      if (seen.every(Number.isFinite)) return seen
    }
  }
  return Array.from(drawn.projection)
}

export const IDENTITY: readonly number[] = Object.freeze([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])

/**
 * Has the floor's vertex shader find its reflection through `mirrorSeen`
 * instead of its own drawn position. Everything before and after the one line
 * (instancing, skinning, the fragment's flip and ripples) is left as it was.
 * Null if the floor no longer writes the line this expects to replace.
 */
export function seenFromMirror(vertexShader: string): string | null {
  const { varying, anchor, uniform } = PUDDLE_SHUTTER
  if (count(vertexShader, varying) !== 1 || count(vertexShader, anchor) !== 1) return null
  return vertexShader
    .replace(varying, `${varying}\nuniform mat4 ${uniform};`)
    .replace(anchor, `vMirror = (${uniform} * mvPosition).xyw;`)
}

function count(source: string, part: string) {
  return source.split(part).length - 1
}
