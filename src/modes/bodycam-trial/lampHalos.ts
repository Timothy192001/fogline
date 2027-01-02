// All measurements in the local coordinates of the building, in metres.
interface Layout { name: string; visible: boolean }

export function visibleHall<T extends Layout>(roots: readonly T[]): T | undefined {
  // The scaffold remains in the scene even when a replacement owns the hall.
  // Prefer the finished building if both are visible during a handover.
  let hall: T | undefined
  for (const root of roots) {
    if (!root.visible) continue
    if (root.name === 'Asylum') return root
    if (root.name === 'Asylum corridor' || (!hall && root.name === 'Trial corridor')) hall = root
  }
  return hall
}

interface Source {
  type: string
  distance: number
  color: { r: number; g: number; b: number }
}

// Use the fixture's throw, never its current power, to identify the shade.
// In the ward the shades are baked into the same mesh as the chandelier
// bulbs. The point lights sit slightly above or below the cloth centre.
const trial = { width: 0.30, rise: 0, power: 3.4 }
const corridor = { width: 0.26, rise: 0, power: 1.5 }
const desk = { width: 0.472, rise: 0.02, power: 2.7 }
const sconce = { width: 0.34, rise: -0.076, power: 4.9 }

export function shadeProfile(layout: string, light: Source) {
  const { r, g, b } = light.color
  if (light.type !== 'PointLight' || !(r > g && g > b && g >= r * 0.4 && b >= r * 0.1)) return
  const range = light.distance
  if (layout === 'Trial corridor' && range === 3.5) return trial
  if (layout === 'Asylum corridor' && range === 4.2) return corridor
  if (layout === 'Asylum') {
    if (range === 4.8) return desk
    if (range === 4.55) return sconce
  }
}

interface Point { x: number; y: number; z: number }
interface Fitting {
  isMesh?: boolean
  position: Point
  material?: unknown
}

/** The unlit, opaque mesh hung exactly on a lamp's light. Go by that, never by
 * the kind of geometry: the halls each cut their shades differently. */
export function shadeOf<T extends Fitting>(nodes: readonly T[], at: Point): T | undefined {
  return nodes.find(({ isMesh, position: p, material }) => {
    const m = material as { isMeshBasicMaterial?: boolean; transparent?: boolean } | undefined
    return isMesh && m?.isMeshBasicMaterial && !m.transparent &&
      (p.x - at.x) ** 2 + (p.y - at.y) ** 2 + (p.z - at.z) ** 2 < 1e-6
  })
}

export function lampGain(intensity: number, nominal: number) {
  return Number.isFinite(intensity) && nominal > 0 ? Math.min(1.25, Math.max(0, intensity / nominal)) : 0
}

export const haloRadius = 2.3 // shade widths

/** Tight scatter at the rim, then a much dimmer skirt across the wood. */
export function haloFalloff(radius: number) {
  const r2 = radius * radius
  const edge = Math.max(0, 1 - (r2 / (haloRadius * haloRadius)) ** 2)
  return (0.74 * Math.exp(-4 * r2) + 0.26 * Math.exp(-r2)) * edge * edge
}

/** A jamb can hide all the cloth while half the billboard remains exposed.
 * Stagger the sample columns to fade in small steps on a lateral pan. */
export function shadeCoverage(width: number, clear: (x: number, y: number) => boolean) {
  let count = clear(0, 0) ? 1 : 0
  for (let i = 1; i <= 3; i++) {
    const x = width * 0.12 * i
    const y = width * (i === 2 ? -0.14 : 0.12)
    if (clear(x, y)) count++
    if (clear(-x, -y)) count++
  }
  return count / 7
}
