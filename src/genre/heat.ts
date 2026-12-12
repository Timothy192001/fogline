// Genre C10.3 / D3.1 (pure, shared by Holdfast and Endure): the heat map. Noisy things add heat to a 16 m cell
// (and half to its 8 neighbours); heat cools each game hour. Above scoutAt, each game hour may send a scout to the
// hottest cell; a scout roll resets that cell to half. Three resets of one cell within 48 game hours send a pack.

/** Tim: heat numbers. events = heat per event (fire and generator are per game hour); fireMax caps a fire's own heat. */
export const HEAT = {
  cell: 16,
  decayPerGameHour: 0.10,
  events: { rifle: 4, pistol: 2, mg: 6, shotgun: 5, explosion: 15, grenade: 12, flamethrower: 8, hammer: 1, fire: 1, generator: 3, sprint: 0, door: 0.05 } as Record<string, number>,
  fireMax: 25,
  scoutAt: 50,
  /** Chance a game hour = heat / scoutDiv (the plan's 'heat/200'). */
  scoutDiv: 200,
  resetTo: 0.5,
  packAfterResets: 3,
  packWindowHours: 48,
  packSize: [12, 20] as [number, number],
  /** Scouts spawn this far from the cell (m). */
  scoutFrom: [60, 90] as [number, number],
  /** Heat over this is not added (keeps numbers sane). */
  max: 200,
}

export type HeatEvent = keyof typeof HEAT.events | string

export interface HeatCell { i: number; j: number; heat: number; resets: number[] }

export interface HeatRoll { kind: 'scout' | 'pack'; i: number; j: number; x: number; z: number; size: number }

export class HeatMap {
  readonly cells = new Map<string, HeatCell>()
  private readonly cellM: number
  constructor(cellM = HEAT.cell) { this.cellM = cellM }

  private key(i: number, j: number): string { return `${i},${j}` }
  cellOf(x: number, z: number): [number, number] { return [Math.floor(x / this.cellM), Math.floor(z / this.cellM)] }
  centre(i: number, j: number): { x: number; z: number } { return { x: (i + 0.5) * this.cellM, z: (j + 0.5) * this.cellM } }
  private get(i: number, j: number): HeatCell {
    const k = this.key(i, j)
    let c = this.cells.get(k)
    if (!c) { c = { i, j, heat: 0, resets: [] }; this.cells.set(k, c) }
    return c
  }
  heatAt(x: number, z: number): number { const [i, j] = this.cellOf(x, z); return this.cells.get(this.key(i, j))?.heat ?? 0 }

  /** Raw add to one cell and half to its neighbours. */
  addAt(x: number, z: number, amount: number): void {
    if (!(amount > 0)) return
    const [i, j] = this.cellOf(x, z)
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const c = this.get(i + di, j + dj)
      c.heat = Math.min(HEAT.max, c.heat + (di === 0 && dj === 0 ? amount : amount / 2))
    }
  }

  /** A noisy thing happened at x,z. `hours`: for per-hour sources (fire, generator), how long it ran. */
  event(kind: HeatEvent, x: number, z: number, hours = 1): void {
    const per = HEAT.events[kind] ?? 0
    if (kind === 'fire') {
      const room = Math.max(0, HEAT.fireMax - this.heatAt(x, z))
      this.addAt(x, z, Math.min(room, per * hours))
      return
    }
    this.addAt(x, z, kind === 'generator' ? per * hours : per)
  }

  hottest(): HeatCell | null {
    let best: HeatCell | null = null
    for (const c of this.cells.values()) if (!best || c.heat > best.heat) best = c
    return best && best.heat > 0 ? best : null
  }

  /** One game hour passes (`now`: game hour). Cools every cell, then rolls the hottest for a scout or a pack. */
  hour(now: number, rnd: () => number): HeatRoll | null {
    for (const [k, c] of this.cells) {
      c.heat *= 1 - HEAT.decayPerGameHour
      c.resets = c.resets.filter((t) => now - t < HEAT.packWindowHours)
      if (c.heat < 0.01 && !c.resets.length) this.cells.delete(k)
    }
    const c = this.hottest()
    if (!c || c.heat < HEAT.scoutAt) return null
    if (rnd() >= c.heat / HEAT.scoutDiv) return null
    c.heat *= HEAT.resetTo
    c.resets.push(now)
    const at = this.centre(c.i, c.j)
    if (c.resets.length >= HEAT.packAfterResets) {
      c.resets = []
      const [a, b] = HEAT.packSize
      return { kind: 'pack', i: c.i, j: c.j, ...at, size: a + Math.floor(rnd() * (b - a + 1)) }
    }
    return { kind: 'scout', i: c.i, j: c.j, ...at, size: 1 }
  }

  /** Where a scout or pack starts: scoutFrom metres away from the cell, in a random direction. */
  spawnFor(r: HeatRoll, rnd: () => number): { x: number; z: number } {
    const [a, b] = HEAT.scoutFrom
    const d = a + rnd() * (b - a), t = rnd() * Math.PI * 2
    return { x: r.x + Math.cos(t) * d, z: r.z + Math.sin(t) * d }
  }

  save(): [number, number, number, number[]][] { return [...this.cells.values()].map((c) => [c.i, c.j, Math.round(c.heat * 100) / 100, c.resets]) }
  static load(raw: unknown, cellM = HEAT.cell): HeatMap {
    const m = new HeatMap(cellM)
    if (Array.isArray(raw)) for (const e of raw) {
      if (!Array.isArray(e) || typeof e[0] !== 'number' || typeof e[1] !== 'number' || typeof e[2] !== 'number') continue
      const c = m.get(e[0], e[1]); c.heat = Math.max(0, Math.min(HEAT.max, e[2])); c.resets = Array.isArray(e[3]) ? e[3].filter((t: unknown) => typeof t === 'number') : []
    }
    return m
  }
}
