// One zombie's charge sets off the others in earshot. Metres, seconds and
// radians. No three import, so node can test it.
import type { Zombie } from './zombieBrain.ts'

export const ROUSE = {
  ear: 8, // how far down the hall a charge carries
  chance: 0.75, // the rest never lift their heads
  notice: [0.15, 0.6], // it shuffles on this long before the cry gets through
  stare: [0.3, 0.6], // then stands and looks round at whoever made it
  run: [1.6, 2.8], // and goes for the player, at least this long
  rest: 6, // before the same one can be set off again
  neck: 1.1, // as far round as it can look
} as const

type Range = readonly [least: number, most: number]
const between = ([least, most]: Range, o: Zombie) => least + (most - least) * o.random()

interface Ear {
  was: Zombie['mode']
  /** Seconds since the cry, or null with nothing to react to. */
  age: number | null
  notice: number
  stare: number
  staring: boolean
  rest: number
  from: Zombie | null
  /** Eased weight of the look, and the way it was going. */
  look: number
  yaw: number
}

const idle = (o: Zombie) => o.mode === 'lurk' || o.mode === 'shamble' || o.mode === 'freeze'

export function makeRouse() {
  const ears = new WeakMap<Zombie, Ear>()
  const earOf = (o: Zombie) => {
    let ear = ears.get(o)
    if (!ear) {
      ear = { was: o.mode, age: null, notice: 0, stare: 0, staring: false, rest: 0, from: null, look: 0, yaw: 0 }
      ears.set(o, ear)
    }
    return ear
  }

  function hear(o: Zombie, from: Zombie) {
    const ear = earOf(o)
    if (o === from || !idle(o) || ear.age !== null || ear.rest > 0) return
    if (Math.hypot(o.x - from.x, o.z - from.z) > ROUSE.ear) return
    ear.rest = ROUSE.rest
    if (o.random() >= ROUSE.chance) return
    Object.assign(ear, { age: 0, notice: between(ROUSE.notice, o), stare: between(ROUSE.stare, o), staring: false, from })
  }

  function react(o: Zombie, ear: Ear, dt: number) {
    if (ear.age === null) return
    // Shot, or already on the player. That matters more.
    if (!idle(o)) {
      ear.age = null
      return
    }
    ear.age += dt
    if (!ear.staring && ear.age >= ear.notice) {
      ear.staring = true
      o.mode = 'freeze'
      o.timer = Infinity // held here until the stare is over
    }
    if (ear.age < ear.notice + ear.stare) return
    ear.age = null
    o.mode = 'sprint'
    o.timer = between(ROUSE.run, o)
    // Not a cry of its own to the rest, or two would set each other off for ever.
    ear.was = 'sprint'
  }

  return {
    /** Call once a frame, after every zombie has moved. */
    step(all: readonly Zombie[], dt: number) {
      if (dt <= 0) return
      for (const o of all) {
        const ear = earOf(o)
        ear.rest = Math.max(0, ear.rest - dt)
        react(o, ear, dt)
      }
      for (const o of all) {
        const ear = earOf(o)
        if (o.mode === 'sprint' && ear.was !== 'sprint') for (const other of all) hear(other, o)
        ear.was = o.mode
      }
      for (const o of all) {
        const ear = earOf(o), looking = ear.age !== null && ear.staring && ear.from
        if (looking) {
          const way = Math.atan2(looking.x - o.x, looking.z - o.z) - o.heading
          ear.yaw = Math.max(-ROUSE.neck, Math.min(ROUSE.neck, Math.atan2(Math.sin(way), Math.cos(way))))
        }
        ear.look += ((looking ? 1 : 0) - ear.look) * (1 - Math.exp(-(looking ? 16 : 10) * dt))
        if (!looking && ear.look < 0.01) ear.look = 0
      }
    },
    /** Yaw of the head off the shoulders, towards the one that cried out. */
    glance: (o: Zombie) => {
      const ear = ears.get(o)
      return ear ? ear.look * ear.yaw : 0
    },
  }
}
