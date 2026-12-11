// The Quartermaster's Crate (plan Step 27): plain rules, tested. Pay to open it; guns flick past for a few
// seconds and one is picked from a weighted table (never one you already carry). Take it in time or it's
// lost. After a few uses it "moves": the lid slams, a whistle goes down the line, it sinks into the mud and
// turns up at another spot.

import { GUNS, type GunId } from './guns.ts'
import { NET } from './trenchnet.ts'
import { RUIN } from './ruin.ts'

export interface CrateSpot { id: string; x: number; z: number; yaw: number; area: string }
export interface CrateEntry { gun: GunId; w: number }

/** Tim: price, timings, how many uses before it moves, the odds, and where it can turn up. */
export const CRATE = {
  cost: 950,
  /** Seconds the guns flick past; seconds you have to take the one it lands on. */
  roll: 3, take: 10,
  /** It moves after a number of uses picked between these (inclusive). */
  moveAfter: [4, 9] as [number, number],
  /** Seconds to slam, sink and come up somewhere else. */
  sink: 2.5, rise: 2,
  /** The odds (weights). Rare guns (scoped rifle, flamethrower, Storm Coil) join with small weights when they exist (Steps 38-41). */
  table: Object.values(GUNS).filter((g) => g.crate > 0).map((g) => ({ gun: g.id, w: g.crate })) as CrateEntry[], // from GUNS (Step 36)
  /** Where it can be: the fire trench, the support line, the ruined farm. The first is where it starts.
   *  yaw: the crate's back (local +z, where the lid hinges) toward the wall behind it. */
  spots: [
    { id: 'trench', x: 36, z: 0.7, yaw: 0, area: 'line' },
    { id: 'support', x: -24, z: NET.support.z + NET.half - 0.27, yaw: 0, area: 'support' },
    { id: 'ruin', x: RUIN.slots.crate[0], z: RUIN.slots.crate[1] + 0.3, yaw: Math.PI, area: 'ruin' },
  ] as CrateSpot[],
}

/** Pick a gun: `roll` 0..1 over the table's weights, leaving out what you carry (if that leaves nothing, the whole table). */
export function pickGun(roll: number, owned: readonly GunId[] = [], table: CrateEntry[] = CRATE.table): GunId {
  let t = table.filter((e) => !owned.includes(e.gun) && e.w > 0)
  if (!t.length) t = table
  const total = t.reduce((n, e) => n + e.w, 0)
  let r = Math.min(0.999999, Math.max(0, roll)) * total
  for (const e of t) { if (r < e.w) return e.gun; r -= e.w }
  return t[t.length - 1].gun
}

/** The chance of each gun for someone carrying `owned` (for the tests and for Tim). */
export function odds(owned: readonly GunId[] = [], table: CrateEntry[] = CRATE.table): Partial<Record<GunId, number>> {
  let t = table.filter((e) => !owned.includes(e.gun) && e.w > 0)
  if (!t.length) t = table
  const total = t.reduce((n, e) => n + e.w, 0)
  const o: Partial<Record<GunId, number>> = {}
  for (const e of t) o[e.gun] = (o[e.gun] ?? 0) + e.w / total
  return o
}

export type CratePhase = 'idle' | 'rolling' | 'offer' | 'sinking' | 'rising'
export type CrateEvent = 'open' | 'landed' | 'taken' | 'lost' | 'slam' | 'moved' | 'up'

/** The crate's state from one moment to the next. `rnd`: 0..1 rolls (Math.random in the game, seeded in tests). */
export class CrateState {
  phase: CratePhase = 'idle'
  t = 0
  spot = 0
  uses = 0
  limit: number
  gun: GunId | null = null
  /** The gun showing while it rolls (changes faster, then slower). */
  showing: GunId = 'rifle'
  private flick = 0
  private slam = false

  private rnd: () => number
  /** The flicking guns while it rolls (looks only: kept off `rnd` so the frame rate can't change what it picks). */
  private look: () => number
  constructor(rnd: () => number, look: () => number = rnd) { this.rnd = rnd; this.look = look; this.limit = this.newLimit() }

  /** Step 89 (Daily Challenge): roll from a seeded stream from now on (a fresh crate: its move count is re-rolled). */
  reseed(rnd: () => number): void { this.rnd = rnd; this.uses = 0; this.limit = this.newLimit() }

  private newLimit(): number { const [a, b] = CRATE.moveAfter; return a + Math.floor(this.rnd() * (b - a + 1)) }

  /** Use it: pay and roll. Returns false if it can't be used now or can't be paid for. */
  open(spend: (cost: number) => boolean, owned: readonly GunId[]): boolean {
    if (this.phase !== 'idle' || !spend(CRATE.cost)) return false
    this.phase = 'rolling'
    this.t = 0
    this.flick = 0
    this.uses++
    this.gun = pickGun(this.rnd(), owned)
    return true
  }

  /** Take the gun on offer (null if there isn't one). */
  take(): GunId | null {
    if (this.phase !== 'offer' || !this.gun) return null
    const g = this.gun
    this.close()
    return g
  }

  private close(): void {
    this.gun = null
    this.t = 0
    if (this.uses >= this.limit) { this.phase = 'sinking'; this.slam = true }
    else this.phase = 'idle'
  }

  /** Move time on; `open(area)` says which spots it may move to. Returns what happened (for sounds). */
  update(dt: number, open: (area: string) => boolean): CrateEvent[] {
    const ev: CrateEvent[] = []
    this.t += dt
    if (this.phase === 'rolling') {
      // flick through the table, slowing as it ends
      this.flick -= dt
      if (this.flick <= 0) {
        const all = CRATE.table.map((e) => e.gun)
        this.showing = all[(all.indexOf(this.showing) + 1 + Math.floor(this.look() * (all.length - 1))) % all.length]
        this.flick = 0.07 + 0.3 * (this.t / CRATE.roll) ** 2
      }
      if (this.t >= CRATE.roll) { this.phase = 'offer'; this.t = 0; this.showing = this.gun!; ev.push('landed') }
    } else if (this.phase === 'offer') {
      if (this.t >= CRATE.take) { ev.push('lost'); this.close() }
    } else if (this.phase === 'sinking') {
      if (this.slam) { ev.push('slam'); this.slam = false }
      if (this.t >= CRATE.sink) {
        const others = CRATE.spots.map((_, i) => i).filter((i) => i !== this.spot && open(CRATE.spots[i].area))
        if (others.length) this.spot = others[Math.floor(this.rnd() * others.length)]
        this.phase = 'rising'; this.t = 0; this.uses = 0; this.limit = this.newLimit()
        ev.push('moved')
      }
    } else if (this.phase === 'rising') {
      if (this.t >= CRATE.rise) { this.phase = 'idle'; this.t = 0; ev.push('up') }
    }
    return ev
  }
}
