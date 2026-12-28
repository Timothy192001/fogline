// The registry mutates entries in place, and can reuse a root for a later life.
// Retain only the live identities and their depths for this one trigger pull.
type Point = { x: number; z: number }
type Actor<T> = { root: T; alive: boolean }

export const STAIN_REACH = 1.2

export function snapshotTargets<T>(zombies: readonly Actor<T>[], origin: Point, direction: Point,
  position: (root: T) => Point): Map<T, number> {
  const live = new Map<T, number>()
  // Roots are at the feet. Intersect the unit shot ray with the vertical plane
  // through each root facing the shot, retaining distance along the pitched ray.
  const flatSq = direction.x ** 2 + direction.z ** 2
  if (flatSq < 1e-8) return live
  for (const { root, alive } of zombies) {
    if (!alive) continue
    const p = position(root)
    const depth = ((p.x - origin.x) * direction.x + (p.z - origin.z) * direction.z) / flatSq
    if (depth > 0 && Number.isFinite(depth)) live.set(root, depth)
  }
  return live
}

export function fatalDepth<T>(live: ReadonlyMap<T, number>, after: readonly Actor<T>[]): number | undefined {
  let nearest: number | undefined
  for (const { root, alive } of after) {
    if (alive) continue
    const depth = live.get(root)
    if (depth !== undefined && (nearest === undefined || depth < nearest)) nearest = depth
  }
  return nearest
}

interface SurfaceHit {
  distance: number
  normalY: number
  material: 'wood' | 'plaster' | 'other'
}

/** Only inspect the first solid return, including cover in front of the victim. */
export function acceptsStain(depth: number, first: SurfaceHit | undefined): boolean {
  return !!first && depth > 0 && first.distance > depth && first.distance <= depth + STAIN_REACH
    && Math.abs(first.normalY) < 0.2 && (first.material === 'wood' || first.material === 'plaster')
}

/** Clip in metres along one edge of a rectangular face. Keep the UV origin
 * fixed at the impact so a narrow door stile crops the mark without shrinking it. */
export function clipSpan(at: number, length: number, radius: number) {
  return [Math.max(-radius, -at), Math.min(radius, length - at)] as const
}
