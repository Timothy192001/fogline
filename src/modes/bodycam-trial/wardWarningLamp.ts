// Hall-local metres. The open pair sits at z=-8. Its plaster extends 120 mm
// into the ward and the wood projects 130 mm into the player's corridor.
export const WARD = {
  wallBack: -8.12,
  trimFront: -7.87,
  trimBottom: 2.765,
  bevel: 0.018,
  lens: { x: 0, y: 2.60, z: -8.86 },
  glassRadius: 0.042,
  glassHalfHeight: 0.058,
  cageRadius: 0.055,
} as const

// Sample only the lower edge of the varnished header. The strip follows the
// soffit, chamfer and front face, going to zero before either jamb. Values
// are additive linear red, intentionally well below the bloom threshold.
export function trimReflection() {
  const { trimFront: z, trimBottom: y, bevel: b } = WARD
  const section = [
    [y, -8, 0],
    [y, z - 0.08, 0.036],
    [y, z - b, 0.064],
    [y + b, z, 0.049],
    [y + 0.045, z, 0.023],
    [y + 0.077, z, 0.006],
    [y + 0.105, z, 0],
  ]
  const position: number[] = [], color: number[] = [], index: number[] = []
  const steps = 32
  for (let i = 0; i <= steps; i++) {
    const u = 2 * i / steps - 1
    const falloff = (1 - u * u) ** 3
    for (const [height, depth, strength] of section) {
      const r = strength * falloff
      position.push(0.82 * u, height, depth)
      color.push(r, 0.009 * r, 0.04 * r)
    }
    if (!i) continue
    for (let j = 0; j < section.length - 1; j++) {
      const a = (i - 1) * section.length + j, c = a + section.length
      index.push(a, c, a + 1, a + 1, c, c + 1)
    }
  }
  return { position, color, index }
}

/** The asylum arrives after texture loading. Track identity, even when one
 * hall replaces another with the same name between consecutive renders. */
export function followWard<T extends { name: string }>(mount: (hall: T) => () => void) {
  let current: T | undefined
  let detach: (() => void) | undefined
  return (children: readonly T[]) => {
    const hall = children.find(child => child.name === 'Asylum corridor')
    if (hall === current) return
    detach?.()
    detach = undefined
    current = hall
    if (hall) detach = mount(hall)
  }
}
