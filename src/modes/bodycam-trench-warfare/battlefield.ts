// Coordinates are metres. The friendly line is centred at x=0, the opposing
// line faces it from x=-36. Both use the same local construction datum.
export const FRONT = -36
export const LIP = -4.35
export const EXITS = [-4.6, -36, -68, -99]
export const SHELTERS = [-1.65, -18.9, -51, -83]
export const PORTS = [0, -16, -32, -48, -64, -80, -96]
export const FIELD = { x0: FRONT - LIP, x1: LIP, z0: -104, z1: 4 }

export function random(seed: number) {
  let s = seed >>> 0
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
}

export function localX(x: number) { return x < FRONT / 2 ? FRONT - x : x }

function shellHoles() {
  const rand = random(718)
  const holes: { x: number; z: number; r: number; depth: number; stretch: number }[] = []
  for (let i = 0; i < 130; i++) {
    const x = -9 - rand() * 18, z = 10 - rand() * 124
    const r = 1.25 + rand() * 2
    if (holes.some(h => (h.x - x) ** 2 + (h.z - z) ** 2 < (h.r + r) ** 2)) continue
    holes.push({ x, z, r, depth: r * (0.3 + 0.16 * rand()), stretch: 0.84 + rand() * 0.34 })
  }
  return holes
}

export const CRATERS = shellHoles()

/** A dished centre, thrown-up broken rim and long shallow drainage ruts.
 * Fade to a flat seam where the revetments meet the field. */
export function terrain(x: number, z: number) {
  const fade = Math.min(1, (-localX(x) - 5) / 2.6)
  if (fade <= 0) return 2
  const grit = 0.036 * Math.sin(4.7 * x + 1.7 * z) * Math.cos(z * 3.1 - x * 2.1)
  let y = 0.12 * Math.sin(0.7 * x + Math.cos(z * 0.32)) + 0.07 * Math.cos(z * 1.4 + x) + grit
  for (const h of CRATERS) {
    if (Math.abs(z - h.z) > 5.5 || Math.abs(x - h.x) > 5) continue
    const d = Math.hypot(x - h.x, (z - h.z) / h.stretch) / h.r * (1 + grit * 1.6)
    if (d > 1.5) continue
    y += h.depth * (0.31 * Math.max(0, 1 - ((d - 1) / 0.44) ** 2) ** 2 - Math.max(0, 1 - d * d) ** 2)
  }
  return 2 + fade * y
}

// Broken entanglements leave paths at each sap head and a few shell cuts.
export const WIRES = [-6, -8.1, -27.6, -30]
export function wireGap(x: number, z: number) {
  return EXITS.some(e => Math.abs(z - e - 0.42 * Math.sin(x * 1.8)) < 1.5)
    || Math.sin(z * 0.52 + x) > 0.935
}

function orchard() {
  const rand = random(902)
  const trees = []
  for (let i = 0; i < 100; i++) {
    const x = i < 46 ? -10 - rand() * 16 : (i % 2 ? 1 : -1) * (4 + rand() * 10) + (i % 2 ? 0 : FRONT)
    const z = 9 - rand() * 124
    if (CRATERS.some(h => (x - h.x) ** 2 + (z - h.z) ** 2 < h.r ** 2)) continue
    if (EXITS.some(e => Math.abs(z - e) < 1) || SHELTERS.some(e => Math.abs(z - e) < 2 && localX(x) < 6)) continue
    trees.push({ x, z, height: 1.6 + rand() * 6, radius: 0.1 + rand() * 0.16 })
  }
  return trees
}
export const TREES = orchard()

export function obstructed(x: number, z: number, radius: number) {
  return WIRES.some(row => Math.abs(x - row) < radius + 0.13 && !wireGap(row, z))
    || TREES.some(t => (x - t.x) ** 2 + (z - t.z) ** 2 < (t.radius + radius) ** 2)
}
