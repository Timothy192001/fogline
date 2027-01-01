// Where the floor shader in asylumMaterials.ts puts standing water. Metres.
// No three import, so node can test it.
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** 0 on dry tile, 1 in a puddle. `pixels` is decayNoise(side), the texture
 * the floor is drawn from, read with the same repeat and smoothing. */
export function waterAt(pixels: Uint8Array, side: number, x: number, z: number): number {
  const wrap = (i: number) => ((i % side) + side) % side
  function read(u: number, v: number, channel: number) {
    const s = u * side - 0.5, t = v * side - 0.5
    const i = Math.floor(s), j = Math.floor(t), a = s - i, b = t - j
    const at = (k: number, l: number) => pixels[4 * (wrap(l) * side + wrap(k)) + channel]
    return ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b)
      + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b) / 255
  }
  const fine = read(x * 1.3, z * 1.3, 1)
  return smooth(0.57, 0.68, read(x * 0.13 + 0.41, z * 0.13 + 0.41, 2) + 0.1 * (fine - 0.5))
}
