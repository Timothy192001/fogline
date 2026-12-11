// Sandbag barricades (plan Step 21): plain rules, tested. Six breach points along the parapet, each a plank
// frame with five layers of sandbags. Zombies that reach one pull the layers off one at a time and climb
// through the gap; you hold use to put layers back (10 Pay each, up to a cap that rises every wave).

/** Tim: barricade numbers. */
export const BARRICADE = {
  /** Where they stand along the line (x, m): clear of the mounted guns (±8.8) and the ladders over the top. */
  xs: [-40, -28, -14, 3, 16, 36],
  /** Layers of sandbags in a full barricade. */
  segments: 5,
  /** Seconds a zombie takes to pull one layer off, by kind. */
  tear: { shambler: 1.2, crawler: 1.6, runner: 0.9, tank: 0.5, howler: 1.5, gasbag: 1.6, stalker: 0.9 } as Record<string, number>,
  /** Seconds of holding use to put one layer back. */
  repair: 0.8,
  /** Share of zombies that make for a barricade (the rest climb the parapet anywhere). */
  pull: 0.75,
  /** ...if there's one within this far (m along the line) of where they were heading. */
  reach: 24,
  /** Climbing speed (x the old climb) through a broken barricade, and over the parapet anywhere else. */
  gapClimb: 1.6,
  wallClimb: 0.55,
  /** Layers that pay in a wave: first wave 6, two more each wave after. */
  paidLayers: (wave: number) => 4 + 2 * Math.max(1, wave),
}

/** Which barricade a zombie heading for `aimX` goes for: the nearest within reach, if `roll` < pull. -1: none. */
export function pickBarricade(aimX: number, xs: readonly number[], roll: number): number {
  if (roll >= BARRICADE.pull) return -1
  let best = -1, bd = BARRICADE.reach
  for (let i = 0; i < xs.length; i++) { const d = Math.abs(xs[i] - aimX); if (d < bd) { bd = d; best = i } }
  return best
}

/** Seconds to pull one layer for this kind of zombie. */
export function tearTime(kind: string): number { return BARRICADE.tear[kind] ?? BARRICADE.tear.shambler }

/** How many layers each barricade has; tearing and rebuilding. */
export class Barricades {
  readonly layers: number[]
  /** Layers rebuilt for Pay this wave. */
  paidThisWave = 0
  constructor(n = BARRICADE.xs.length) { this.layers = new Array(n).fill(BARRICADE.segments) }

  /** Pull one layer off. False if there's nothing left to pull. */
  tear(i: number): boolean {
    if (this.layers[i] <= 0) return false
    this.layers[i]--
    return true
  }

  /** Put one layer back. Returns the Pay it earns (0 past this wave's cap), or -1 if it was already whole. */
  repair(i: number, wave: number, payPerLayer: number): number {
    if (this.layers[i] >= BARRICADE.segments) return -1
    this.layers[i]++
    if (this.paidThisWave >= BARRICADE.paidLayers(wave)) return 0
    this.paidThisWave++
    return payPerLayer
  }

  broken(i: number): boolean { return this.layers[i] <= 0 }
  newWave(): void { this.paidThisWave = 0 }
  reset(): void { this.layers.fill(BARRICADE.segments); this.paidThisWave = 0 }
}
