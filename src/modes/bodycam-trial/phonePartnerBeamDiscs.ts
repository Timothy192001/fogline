export function usePartnerBeamDiscs(quality: string, coarsePointer: boolean): boolean {
  return coarsePointer && (quality === 'auto' || quality === 'low')
}

/** partnerHaze.ts uses disc = 2 * position.xy and discards at |disc| >= 1.
 * Put the midpoints of the edges on that circle. Starting half a sector
 * around puts four tangent edges flush with the original unit square.
 * The shader projects every corner at the same eye depth, so the area
 * ratio 12 * (1/2)^2 * tan(pi/12) ≈ 0.80385 survives projection. */
export function partnerBeamDisc() {
  const sides = 12
  const halfSector = Math.PI / sides
  const radius = 0.5 / Math.cos(halfSector)
  const position = new Float32Array(3 * sides)
  for (let i = 0; i < sides; i++) {
    const angle = (2 * i + 1) * halfSector
    position[3 * i] = radius * Math.cos(angle)
    position[3 * i + 1] = radius * Math.sin(angle)
  }

  // Fan from the first rim vertex for ten triangles. Sharing the diagonal
  // endpoints prevents cracks or double coverage in the additive pass.
  const index = new Uint16Array(3 * (sides - 2))
  for (let i = 0; i < sides - 2; i++) {
    index[3 * i] = 0
    index[3 * i + 1] = i + 1
    index[3 * i + 2] = i + 2
  }
  return { position, index }
}
