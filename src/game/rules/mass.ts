// Massive Swarm, the great push (rules): thousands of the dead a wave against hundreds of men in four lines.
// The fire trench, then five sandbag breastworks behind it (the support and reserve lines). The crowd is data (game/mass.ts
// draws it as cards, one draw call); the men on the lines are cards too, firing at it by the odds below; the heavy
// guns on every line fire on their own when nobody mans them. When enough of the dead reach a line it falls: the
// men left on it fall back to the next, and so do you. Lose the last line and the battle is lost. Plain numbers
// and functions here (no three), so the tests can run the whole battle.

export interface MassLine {
  name: string
  /** The line's front face (z): the dead walk to it. */
  z: number
  /** Where the men stand (z) and how far along it runs (x). */
  stand: number
  x0: number; x1: number
  /** Men on it at the start of a wave. */
  men: number
  /** Machine guns (x) and heavy guns (x) on it. The fire trench's own two (±8.8) and the swarm's two (±30.8) are
   *  already there (emplacement.ts, game.ts); `guns` here are only the new ones. */
  guns: number[]
  heavy: number[]
  /** A breastwork to build (sandbags on open ground); false for the fire trench, which is dug already. */
  berm: boolean
}

export const MASS = {
  /** The crowd a wave: base + per wave, up to max. Wave 1: 3,200; wave 5: 6,000; wave 10: 9,500. */
  wave: { base: 2500, per: 700, max: 20000 },
  /** At most this many on the field at once (drawn as cards); the rest wait in the fog. */
  field: { low: 700, medium: 1100, high: 2600 } as Record<'low' | 'medium' | 'high', number>,
  /** How many step out of the fog a second while there's room. */
  releasePerSec: 100,
  /** Walking pace (m/s) and where they come from (x range, z range). */
  speed: [1.0, 1.9] as [number, number],
  from: { x: [-115, 115] as [number, number], z: [-175, -120] as [number, number] },
  lines: [
    { name: 'the fire trench', z: -1.2, stand: 0.36, x0: -100, x1: 100, men: 170, guns: [], heavy: [-4.4, 4.4, -46.2, 46.2], berm: false },
    { name: 'the support line', z: 39.1, stand: 39.62, x0: -28, x1: 32, men: 64, guns: [-24, 24], heavy: [-6, 6], berm: false },
    { name: 'the first reserve line', z: 60, stand: 61.4, x0: -56, x1: 56, men: 80, guns: [-22, 22], heavy: [-5, 5], berm: true },
    { name: 'the second reserve line', z: 78, stand: 79.4, x0: -52, x1: 52, men: 70, guns: [-20, 20], heavy: [-5, 5], berm: true },
    { name: 'the third reserve line', z: 96, stand: 97.4, x0: -48, x1: 48, men: 70, guns: [-19, 19], heavy: [-5, 5], berm: true },
    { name: 'the last line', z: 114, stand: 115.4, x0: -44, x1: 44, men: 70, guns: [-18, 18], heavy: [-5, 5], berm: true },
  ] as MassLine[],
  /** A line falls when this many have got into it (the men bayonet them out at `clear` a second), or its men are gone. */
  overrun: 140, clear: 2.5,
  /** Each one that gets in kills a man with this chance. */
  killsMan: 0.45,
  /** The men: a shot every `every` s each, out to `range` m, hitting with `hit` at point blank, less further out. */
  men: { every: [5, 9] as [number, number], range: 130, hit: 0.5 },
  /** Guns nobody mans: rounds a second, the odds a round kills, range. Heavy guns hit harder and go through. */
  gun: { rate: 7, hit: 0.2, range: 150 },
  heavyGun: { rate: 5, hit: 0.35, range: 170, through: 2 },
  /** Artillery and trench mortars on the crowd (Tim: "way more"): a salvo of `salvo` shells every `every` s, each
   *  killing within `r` m with `kill` odds, at least `ahead` m out. */
  shells: { every: [1.0, 2.2] as [number, number], salvo: 2, r: 6, kill: 0.85, ahead: 30 },
  /** Survivors of a fallen line who reach the next (the rest are lost on the way). */
  fallBack: 0.6,
  /** Close to you (m): a member becomes a full zombie while the fire trench holds (if one's free); within `bite` m of
   *  you it claws for `dps`. */
  near: 30, bite: 1.3, dps: 9,
  /** How hard a body is to hit (m): its half-width, and its height. */
  body: { r: 0.42, h: 1.8 },
  /** Pay for each one killed, by you and by the line. */
  pay: { you: 2, line: 0 },
}

export function crowdSize(n: number): number {
  const W = MASS.wave
  return Math.min(W.max, W.base + W.per * Math.max(1, Math.floor(n)))
}

// Tuned with the battle in rules/mass.test.ts (no player): waves 1-2 hold the fire trench, it falls about wave 4-6,
// the support and reserve lines one by one after it, all of it by wave 12. You on a heavy gun push all of that later.

/** The odds a rifleman's shot kills at distance d. */
export function menHit(d: number): number {
  const M = MASS.men
  return d > M.range ? 0 : M.hit * (1 - 0.7 * d / M.range)
}

/** Where along the ray (o + dir t) it passes closest to a standing body at (x, g, z), if it passes through it:
 *  the t, or -1. dir need not be unit length; t is in its units. */
export function rayBody(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, x: number, g: number, z: number, range: number, scale = 1): number {
  const hh = dx * dx + dz * dz
  if (hh < 1e-9) return -1
  const t = ((x - ox) * dx + (z - oz) * dz) / hh
  if (t <= 0 || t > range) return -1
  const px = ox + dx * t - x, pz = oz + dz * t - z
  if (px * px + pz * pz > MASS.body.r * MASS.body.r * scale * scale) return -1
  const y = oy + dy * t
  return y > g + 0.05 && y < g + MASS.body.h * scale ? t : -1
}

/** The next line still standing after line i (or -1: none left). */
export function nextLine(i: number): number {
  return i + 1 < MASS.lines.length ? i + 1 : -1
}

/** Where along a line a man stands: `k` of `n`, spread evenly, kept `gap` m clear of the spots in `keep`. */
export function manX(line: MassLine, k: number, n: number, keep: number[], gap = 1.1): number {
  let x = line.x0 + 1 + (line.x1 - line.x0 - 2) * (k + 0.5) / Math.max(1, n)
  // pushed off a kept place, it may land by another: push on (the same way) till it's clear of them all
  let dir = 0
  for (let n = 0; n < 8; n++) {
    const s = keep.find((s) => Math.abs(x - s) < gap - 1e-6)
    if (s === undefined) break
    if (!dir) dir = x < s ? -1 : 1
    x = s + dir * gap
  }
  return x
}

// First contact is already inside artillery range. Accelerating releases are
// charged to the same finite wave as later ranks.
export const PUSH = { first: 280, breach: 84, regroup: 38, step: -.68 }
export function rank(line:number,opening:boolean,age:number,random:()=>number){
  const runner=random()<Math.min(.38,.12+age*.008)
  const width=opening?19:line===0?54:28
  const x=(random()*2-1)*width
  const z=opening?-10-random()*21:line===0?-29-random()*28:MASS.lines[line].z-23-random()*16
  return {x,z,speed:runner?3.65+random()*1.12:1.15+random()*.83,runner}
}


// Use the same scale as the rendered crowd. Upper shoulder grazes are body hits.
export function crowdHead(height: number, lateralSq: number, scale: number): boolean {
  return height >= 1.48 * scale && height < MASS.body.h * scale && lateralSq <= (0.19 * scale) ** 2
}

/** Advance one walk or sprint cycle per pair of steps, even through changes of speed. */
export function stridePhase(phase: number, metres: number, scale: number, runner: boolean): number {
  return (phase + metres / (scale * (runner ? 2.64 : 1.38))) % 1
}

// A numbered wave has a finite budget. Both surges and stragglers spend it.
export const PRESSURE = { first: 1220, surge: 980, lull: 26, trickle: 1.25, thin: 24 }
export class SwarmPressure {
  lull = 0
  surge = 1
  quota = PRESSURE.first
  private credit = PUSH.first
  private clearing = 0
  get thinning() { return this.quota === 0 && this.lull === 0 }

  take(dt: number, rate: number, waiting: number, alive: number, room: number): number {
    if (!waiting) { this.lull = 0; return 0 }
    if (this.lull > 0) {
      this.lull = Math.max(0, this.lull - dt)
      if (!this.lull) {
        this.surge++
        this.quota = PRESSURE.surge
        this.credit = PUSH.first
        this.clearing = 0
      }
    } else if (this.thinning) {
      this.clearing += dt
      // Isolated walkers caught on wire shouldn't stall a counterattack forever.
      if (alive > PRESSURE.thin && this.clearing < 32) return 0
      this.lull = PRESSURE.lull
      this.credit = 0
    }
    this.credit += dt * (this.lull ? PRESSURE.trickle : rate)
    const count = Math.min(waiting, Math.max(0, room), Math.floor(this.credit), this.lull ? waiting : this.quota)
    if (!this.lull) this.quota -= count
    this.credit = Math.min(this.credit - count, 8)
    return count
  }
}
