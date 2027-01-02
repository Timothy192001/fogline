// How a zombie keeps its feet when a round knocks it back. The shoes stay where
// they are until one of them steps out to catch the weight, then the other
// closes up after it. Metres, seconds and radians on the floor plane, with a
// heading of 0 facing +Z. No three import, so node can test it.
export const CATCH = {
  full: 1.15, // knock-back, in m/s, that counts as a full step
  brace: [0.1, 0.17], // how far past the hips the catching foot lands, and more for a full hit
  close: 0.07, // the other one stays this far in front of them
  width: 0.11, // each side of the centre line
  first: [0.02, 0.17], // seconds from the hit to lift-off and landing
  second: [0.17, 0.33],
  settle: 0.09, // a foot caught in the air comes down in this
  lift: 0.085, // top of a full step
  sink: 0.07, // how far the hips drop onto the bent leg
  let: 0.16, // seconds for the clip to take its feet back
  slide: 0.6, // moved further than this in one frame, it is somewhere else
} as const

/** How quickly zombieBrain's advance() takes off knock-back and speed. */
const DRAG = { knock: 7, speed: 9 }

export interface Spot { x: number; /** Above the floor. */ y: number; z: number }
interface Foot { from: Spot; to: { x: number; z: number }; first: boolean }

/** What this needs from a Zombie in zombieBrain.ts. */
export interface Struck { mode: string; x: number; z: number; heading: number; speed: number; kx: number; kz: number }

const ease = (t: number, a: number, b: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return x * x * (3 - 2 * x)
}

export class CatchStep {
  /** 1 while the feet are this class's to place, 0 when they are the clip's. */
  weight = 0
  private age = Infinity
  private force = 0
  private knock = 0
  private feet: Foot[] = []
  private x = NaN
  private z = NaN

  /** Call after the zombie has moved. `shoes` is where its left and right
   * ankles were drawn last frame. */
  update(o: Struck, shoes: readonly [Spot, Spot], dt: number) {
    if (dt <= 0) return
    if (!(Math.hypot(o.x - this.x, o.z - this.z) < CATCH.slide)) this.weight = this.knock = 0
    this.x = o.x
    this.z = o.z
    this.age += dt
    // Knock-back only ever fades, except when another round goes in.
    const knock = Math.hypot(o.kx, o.kz), hit = o.mode === 'stagger' && knock > this.knock + 1e-6
    this.knock = knock
    if (hit) this.start(o, shoes, knock)
    else if (o.mode !== 'stagger') this.weight = Math.max(0, this.weight - dt / CATCH.let)
  }

  private start(o: Struck, shoes: readonly [Spot, Spot], knock: number) {
    this.age = 0
    this.weight = 1
    this.force = Math.min(1, knock / (0.8 * CATCH.full))
    const bx = o.kx / knock, bz = o.kz / knock // the way the round went
    const fx = Math.sin(o.heading), fz = Math.cos(o.heading)
    // Where the hips will come to rest.
    const x = o.x + o.kx / DRAG.knock + fx * o.speed / DRAG.speed
    const z = o.z + o.kz / DRAG.knock + fz * o.speed / DRAG.speed
    // The foot already further that way does the catching, so the legs never cross.
    const along = shoes.map(s => s.x * bx + s.z * bz)
    const back = along[0] > along[1] ? 0 : 1
    const brace = CATCH.brace[0] + CATCH.brace[1] * this.force
    this.feet = shoes.map((from, i) => {
      const out = i ? -CATCH.width : CATCH.width, way = i === back ? brace : -CATCH.close
      return { from: { ...from }, to: { x: x + fz * out + bx * way, z: z - fx * out + bz * way }, first: false }
    })
    const far = this.feet.map(({ from, to }) => Math.hypot(to.x - from.x, to.z - from.z))
    // Off balance backwards, the catching foot goes first. A runner whose
    // trailing leg is nearly there already brings the other one down instead.
    this.feet[far[back] > 0.5 * far[1 - back] ? back : 1 - back].first = true
  }

  /** Where to put the left (0) or right (1) ankle. `sole` is its height with
   * the shoe flat on the floor. */
  foot(i: 0 | 1, sole: number): Spot {
    const { from, to, first } = this.feet[i]
    const [up, down] = first ? CATCH.first : CATCH.second
    const t = ease(this.age, up, down)
    const stride = Math.min(1, Math.hypot(to.x - from.x, to.z - from.z) / 0.3)
    return {
      x: from.x + (to.x - from.x) * t,
      y: from.y + (sole - from.y) * ease(this.age, 0, CATCH.settle) + CATCH.lift * stride * 4 * t * (1 - t),
      z: from.z + (to.z - from.z) * t,
    }
  }

  /** Metres the hips drop, already weighted. */
  get sink(): number {
    if (!this.weight) return 0
    return this.weight * CATCH.sink * this.force * ease(this.age, 0, CATCH.first[1]) * (1 - 0.6 * ease(this.age, CATCH.second[0], 0.5))
  }
}
