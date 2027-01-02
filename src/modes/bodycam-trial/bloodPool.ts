// Blood that spreads from under a body once it is down. Metres and seconds.
// No three import, so node can test it.
export const POOL = {
  /** Pools at once. The oldest gives way. */
  most: 6,
  head: 0.46, // how far out each wound's pool ends up
  body: 0.6, // it has to get clear of the chest it starts under
  spread: 7, // it slows down over about this long
  low: 0.32, // a wound this near the floor has landed
  still: 0.35, // once it is also moving slower than this
  wait: 3.4, // however it lies, the ragdoll is over by now
  edge: 1.3, // the ragged outline stays inside this many radii
} as const

/** The player's own Gore setting, as a multiple of the size. */
export const poolGore = (gore: string) => gore === 'off' ? 0 : gore === 'reduced' ? 0.6 : 1

/** Share of its final radius. It runs out quickly, then creeps. */
export const poolGrowth = (age: number) => age <= 0 ? 0 : Math.sqrt(1 - Math.exp(-age / POOL.spread))

/** Follows one body's wound to the floor. */
export class Drain {
  private age = 0
  private x = NaN
  private y = NaN
  private z = NaN
  private done = false

  /** `height` is above the floor. True once, on the step the pool starts. */
  settle(x: number, height: number, z: number, dt: number): boolean {
    if (this.done || dt <= 0) return false
    const speed = Math.hypot(x - this.x, height - this.y, z - this.z) / dt // NaN on the first step
    this.x = x
    this.y = height
    this.z = z
    this.age += dt
    this.done = this.age >= POOL.wait || height < POOL.low && speed < POOL.still
    return this.done
  }
}

/** Centre x and z, final radius and time of birth of each pool, packed for the
 * shader. A radius of 0 is an empty slot. */
export class Pools {
  readonly data = new Float32Array(POOL.most * 4)
  private next = 0

  /** Returns the slot it took. */
  add(x: number, z: number, radius: number, now: number): number {
    const slot = this.next
    this.data.set([x, z, radius, now], slot * 4)
    this.next = (slot + 1) % POOL.most
    return slot
  }
}
