// Zombies that meet in the hall. The faster one goes through with its shoulder
// and the other is thrown aside. Metres, seconds and radians on the floor
// plane. No three import, so node can test it.
import { ZOMBIE, hearShot, type Zombie } from './zombieBrain.ts'

export const BARGE = {
  touch: 0.05, // on top of the space that a body keeps to itself
  least: 1.1, // closing slower than this (m/s) is a brush, and nothing shows
  full: 3.6, // closing speed of the heaviest one
  knock: 1.9, // speed the struck one is thrown at, m/s. It dies away in 0.4 s
  check: 0.5, // of the runner's speed, lost to the heaviest
  rest: 1.5, // seconds before the same two can do it again
  lasts: 0.8, // from the meeting to both upright again
  peak: 0.09, // how soon the struck body is bent furthest
  lean: 0.42,
  swing: 0.6,
} as const

type Body = Pick<Zombie, 'x' | 'z' | 'heading' | 'speed' | 'kx' | 'kz'>

/** What one body is still showing. (x, z) is the unit way it was pushed along
 * the floor, or for the runner the way it drove its shoulder. */
export interface Knock { age: number; force: number; x: number; z: number; struck: boolean; /** 1 turns it to its left. */ turn: 1 | -1 }
export interface Meeting { x: number; z: number; force: number }

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
const ease = (t: number, a: number, b: number) => {
  const x = clamp((t - a) / (b - a), 0, 1)
  return x * x * (3 - 2 * x)
}
const standing = ({ mode }: Zombie) => mode !== 'waiting' && mode !== 'dead'
/** Its own speed along (nx, nz), counting any push it has not lost yet. */
const along = (o: Body, nx: number, nz: number) =>
  (Math.sin(o.heading) * o.speed + o.kx) * nx + (Math.cos(o.heading) * o.speed + o.kz) * nz

export function makeCrowd() {
  const knocks = new Map<Zombie, Knock>()
  const met = new Map<Zombie, Map<Zombie, number>>()
  let clock = 0

  function meet(a: Zombie, b: Zombie): Meeting | undefined {
    const gap = Math.hypot(b.x - a.x, b.z - a.z)
    if (gap > ZOMBIE.space + BARGE.touch || gap < 1e-4) return
    if (clock - (met.get(a)?.get(b) ?? -Infinity) < BARGE.rest) return
    const nx = (b.x - a.x) / gap, nz = (b.z - a.z) / gap
    const fromA = along(a, nx, nz), fromB = -along(b, nx, nz)
    if (fromA + fromB < BARGE.least) return
    if (!met.has(a)) met.set(a, new Map())
    met.get(a)!.set(b, clock)

    const [runner, other, sign] = fromA >= fromB ? [a, b, 1] : [b, a, -1]
    const px = nx * sign, pz = nz * sign // from the runner to the other
    const force = clamp((fromA + fromB) / BARGE.full, 0, 1)
    // Which side of the runner it is on. Dead ahead, the nearer wall is no
    // place to be thrown, so it goes towards the middle of the hall.
    const rx = -Math.cos(runner.heading), rz = Math.sin(runner.heading) // the runner's right
    const off = px * rx + pz * rz
    const right = Math.abs(off) > 0.12 ? Math.sign(off) : Math.sign(-other.x * rx) || 1
    // Mostly out of the way and only partly along with it. A pile-up at the
    // lens must open, not press on into the player.
    let wx = 0.45 * px + 0.9 * right * rx, wz = 0.45 * pz + 0.9 * right * rz
    const way = Math.hypot(wx, wz)
    wx /= way
    wz /= way
    other.kx += BARGE.knock * force * wx
    other.kz += BARGE.knock * force * wz
    runner.speed *= 1 - BARGE.check * force
    hearShot(other) // nothing sleeps through that

    // Struck on its right, it is spun to its left, and the other way about.
    const from = -(wx * -Math.cos(other.heading) + wz * Math.sin(other.heading))
    knocks.set(other, { age: 0, force, x: wx, z: wz, struck: true, turn: from >= 0 ? 1 : -1 })
    // The runner leads with the shoulder on that side.
    knocks.set(runner, { age: 0, force, x: px, z: pz, struck: false, turn: right > 0 ? 1 : -1 })
    return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, force }
  }

  return {
    /** Once a frame, before the bodies move. Returns the heaviest new meeting. */
    update(cast: readonly Zombie[], dt: number): Meeting | undefined {
      if (dt <= 0) return
      clock += dt
      for (const [o, knock] of knocks) {
        knock.age += dt
        if (knock.age >= BARGE.lasts || !standing(o)) knocks.delete(o)
      }
      let heaviest: Meeting | undefined
      cast.forEach((a, i) => {
        for (const b of cast.slice(i + 1)) {
          const meeting = standing(a) && standing(b) ? meet(a, b) : undefined
          if (meeting && meeting.force > (heaviest?.force ?? 0)) heaviest = meeting
        }
      })
      return heaviest
    },
    knock: (o: Zombie) => knocks.get(o),
  }
}

/** `lean` tips the trunk along the knock's (x, z), `yaw` turns the shoulders to
 * the left, and `head` is how far the head is left behind. */
export function bargePose({ age, force, struck, turn }: Knock) {
  const b = BARGE, up = ease(age, 0, struck ? b.peak : 0.06), down = 1 - ease(age, struck ? 0.16 : 0.1, b.lasts)
  const k = force * up * down * (struck ? 1 : 0.55)
  // The neck whips after the shoulders, then comes back past them.
  const whip = force * (struck ? 1 : 0.4) * (up * (1 - ease(age, 0.1, 0.3)) - 0.45 * ease(age, 0.14, 0.34) * (1 - ease(age, 0.4, b.lasts)))
  return { lean: b.lean * k, yaw: turn * b.swing * k, head: 0.5 * whip }
}
