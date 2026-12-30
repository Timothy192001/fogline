/** Only the primary pointer counts. A desktop can also have a touchscreen. */
export function phoneSmokeEnabled(query?: (media: string) => { matches: boolean }): boolean {
  return query?.('(pointer: coarse)').matches ?? false
}

/** discharge.ts uses position.xy both for the billboard offset and for
 * length(disc) in the fragment shader. The diagonal tangent x + y = sqrt(2)
 * meets x = 1 at y = sqrt(2) - 1. Float32 rounds this slightly outwards.
 * All vertices of a puff have the same eye depth, so the projected area
 * ratio to the original quad stays 2 * (sqrt(2) - 1) at every distance. */
export function smokeOctagon() {
  const t = Math.SQRT2 - 1
  const positions = new Float32Array([
    -t, -1, 0,  t, -1, 0,
     1, -t, 0,  1,  t, 0,
     t,  1, 0, -t,  1, 0,
    -1,  t, 0, -1, -t, 0,
  ])
  // Counter-clockwise fan from the first corner. No extra centre vertex.
  const indices = [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]
  return { positions, indices }
}
