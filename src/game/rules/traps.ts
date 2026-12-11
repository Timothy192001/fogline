// Traps (plan Step 32): plain rules, tested. Three of them, all bought with Pay and all on cool-down timers:
//   - the electric wire: a stretch of the nearest wire belt, live for 25 s (needs the generator running);
//   - the petrol trench: a channel across the ruined farm's floor that floods and burns for 20 s;
//   - spring mines: a box of 4 to carry over the top and push into the mud of no-man's-land.
// Traps kill zombies, and they hurt the player and the squad just the same if they walk in.

export type TrapId = 'wire' | 'petrol'

/** Tim: prices, timings, where they are and how hard they hit. Metres, seconds, Pay, health points. */
export const TRAPS = {
  wire: {
    name: 'electric wire', cost: 1000, secs: 25, cool: 60, power: true,
    /** The live stretch: the wire line nearest the trench (map T.wire[0]), between these x; how deep the belt is. */
    z: -7, x0: -16, x1: 16, belt: 0.9,
    /** The switch box on the fire trench's back wall (x, z). */
    switch: [12.0, 0.93] as [number, number],
    /** Zombies in it die; the player and squad lose this much every `tick` s. */
    hurt: 25, tick: 0.5,
  },
  petrol: {
    name: 'petrol trench', cost: 1000, secs: 20, cool: 60, power: false,
    /** The channel across the ruined farm (inside the back breaches): x range, centre z, half width. */
    x0: -41.2, x1: -20.6, z: -62.9, half: 0.6,
    /** Seconds from the valve opening to the flames (the petrol runs along it). */
    flood: 1.2,
    /** The valve by the door, inside (x, z). */
    valve: [-20.55, -56.4] as [number, number],
    /** Damage every `tick` s to anything standing in it while it burns (zombies and you alike). */
    burn: 60, hurt: 15, tick: 0.4,
  },
  mines: {
    name: 'spring mines', cost: 750, count: 4, cool: 60,
    /** The box of mines on the fire trench's back wall (x, z). */
    box: [-7.0, 0.93] as [number, number],
    /** Where one can go: out past the front wall, this far into no-man's-land at most, and this far apart. */
    near: -2.5, far: -60, apart: 2,
    /** A zombie this close sets it off; it jumps for `jump` s and bursts. Inside `kill` m zombies die; out to
     *  `reach` m everyone is hurt, from `hurt` down to nothing. Most on the field at once. */
    trigger: 1.3, jump: 0.35, kill: 2.5, reach: 5, hurt: 90, max: 8,
  },
}

/** In the live stretch of wire? */
export function inLiveWire(x: number, z: number): boolean {
  const w = TRAPS.wire
  return x > w.x0 && x < w.x1 && Math.abs(z - w.z) < w.belt
}

/** Standing in the petrol channel? */
export function inPetrol(x: number, z: number): boolean {
  const p = TRAPS.petrol
  return x > p.x0 && x < p.x1 && Math.abs(z - p.z) < p.half
}

/** A trap's run / cool-down clock. */
export class TrapTimer {
  phase: 'ready' | 'on' | 'cool' = 'ready'
  t = 0
  readonly secs: number
  readonly cool: number
  constructor(secs: number, cool: number) { this.secs = secs; this.cool = cool }

  /** Seconds left in the current phase (0 when ready). */
  get left(): number { return this.phase === 'on' ? this.secs - this.t : this.phase === 'cool' ? this.cool - this.t : 0 }
  start(): void { this.phase = 'on'; this.t = 0 }
  /** Tick: 'off' when it stops running, 'ready' when the cool-down is over. */
  update(dt: number): 'off' | 'ready' | null {
    if (this.phase === 'ready') return null
    this.t += dt
    if (this.phase === 'on' && this.t >= this.secs) { this.phase = 'cool'; this.t = 0; return 'off' }
    if (this.phase === 'cool' && this.t >= this.cool) { this.phase = 'ready'; this.t = 0; return 'ready' }
    return null
  }
  reset(): void { this.phase = 'ready'; this.t = 0 }
}

/** Switch the wire on / open the valve: what happened. `spend` takes the Pay (false: not enough). */
export function buyTrap(id: TrapId, timer: TrapTimer, spend: (n: number) => boolean, powered: boolean): 'ok' | 'busy' | 'power' | 'poor' {
  if (timer.phase !== 'ready') return 'busy'
  if (TRAPS[id].power && !powered) return 'power'
  if (!spend(TRAPS[id].cost)) return 'poor'
  timer.start()
  return 'ok'
}

/** What the prompt says. */
export function trapLabel(id: TrapId, timer: TrapTimer, powered: boolean): string {
  const t = TRAPS[id]
  if (timer.phase === 'on') return `${t.name}: live ${Math.ceil(timer.left)} s`
  if (timer.phase === 'cool') return `${t.name}: ready in ${Math.ceil(timer.left)} s`
  if (t.power && !powered) return `${t.name}: needs power`
  return id === 'wire' ? 'switch on the electric wire' : 'open the petrol valve'
}

/** Damage tick: call each frame with dt; returns how many ticks of `every` s passed. */
export class Ticker {
  private acc = 0
  readonly every: number
  constructor(every: number) { this.every = every }
  step(dt: number): number { this.acc += dt; const n = Math.floor(this.acc / this.every); this.acc -= n * this.every; return n }
  reset(): void { this.acc = 0 }
}

export interface Mine { x: number; z: number; phase: 'armed' | 'jump' | 'gone'; t: number }

/** How much a mine bursting `d` m away hurts the player or a soldier. */
export function mineHurt(d: number): number {
  const m = TRAPS.mines
  return d >= m.reach ? 0 : Math.round(m.hurt * (1 - d / m.reach))
}

/** The spring mines: the box (and its cool-down), the ones you carry, the ones in the ground. */
export class MineField {
  carried = 0
  mines: Mine[] = []
  readonly box = new TrapTimer(0, TRAPS.mines.cool)

  /** Take a box of mines. */
  buy(spend: (n: number) => boolean): 'ok' | 'carrying' | 'cool' | 'poor' {
    if (this.carried > 0) return 'carrying'
    if (this.box.phase !== 'ready') return 'cool'
    if (!spend(TRAPS.mines.cost)) return 'poor'
    this.carried = TRAPS.mines.count
    this.box.phase = 'cool'; this.box.t = 0
    return 'ok'
  }

  /** Can one go here? Out in no-man's-land (`blocked`: the ruin, say), and not on top of another. */
  canPlace(x: number, z: number, blocked = false): boolean {
    const m = TRAPS.mines
    if (this.carried <= 0 || blocked || z > m.near || z < m.far) return false
    if (this.mines.filter((k) => k.phase === 'armed').length >= m.max) return false
    return !this.mines.some((k) => k.phase !== 'gone' && Math.hypot(k.x - x, k.z - z) < m.apart)
  }

  place(x: number, z: number, blocked = false): Mine | null {
    if (!this.canPlace(x, z, blocked)) return null
    this.carried--
    const k: Mine = { x, z, phase: 'armed', t: 0 }
    this.mines = this.mines.filter((o) => o.phase !== 'gone')
    this.mines.push(k)
    return k
  }

  /** Tick with where the zombies are: mines that jumped this frame, and mines that burst. */
  update(dt: number, zombies: { x: number; z: number }[]): { jumped: Mine[]; burst: Mine[] } {
    this.box.update(dt)
    const jumped: Mine[] = [], burst: Mine[] = []
    for (const k of this.mines) {
      if (k.phase === 'armed') {
        if (zombies.some((z) => Math.hypot(z.x - k.x, z.z - k.z) < TRAPS.mines.trigger)) { k.phase = 'jump'; k.t = 0; jumped.push(k) }
      } else if (k.phase === 'jump') {
        k.t += dt
        if (k.t >= TRAPS.mines.jump) { k.phase = 'gone'; burst.push(k) }
      }
    }
    return { jumped, burst }
  }

  label(): string {
    if (this.carried > 0) return `spring mines: carrying ${this.carried}`
    if (this.box.phase !== 'ready') return `spring mines: more in ${Math.ceil(this.box.left)} s`
    return `take ${TRAPS.mines.count} spring mines`
  }

  reset(): void { this.carried = 0; this.mines = []; this.box.reset() }
}
