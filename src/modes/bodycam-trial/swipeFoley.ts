import { bandNoise, normalize, seeded } from './audioSynth.ts'
import { ZOMBIE, swipeArc, type Zombie } from './zombieBrain.ts'

const start = 0.32 // the hand leaves the windup beside the ear
const end = 0.6 // it trails off below the lens
const length = end - start

interface Point { x: number; y: number; z: number }
export interface SwipePass { from: Point; to: Point; seconds: number; volume: number }

/** Cross the forward stroke once, including a swing the player backs out of.
 * Match grapple's wrist targets but keep the sound within reach of the body. */
export function swipePass(o: Zombie, previous: number, lens: Point): SwipePass | null {
  if (o.mode !== 'claw' || previous >= start || o.swipe < start || o.swipe >= ZOMBIE.lands) return null
  const dx = lens.x - o.x, dz = lens.z - o.z
  const distance = Math.hypot(dx, dz)
  const reach = ZOMBIE.reach / Math.max(ZOMBIE.reach, distance)
  const x = o.x + dx * reach, z = o.z + dz * reach
  const s = Math.sin(o.heading), c = Math.cos(o.heading)
  function hand(phase: number) {
    const { out, up } = swipeArc(phase)
    return { x: x - 0.19 * s - o.arm * out * c, y: lens.y + up, z: z - 0.19 * c + o.arm * out * s }
  }
  return {
    from: hand(o.swipe), to: hand(end),
    seconds: (end - o.swipe) * o.swipeTime,
    volume: 0.32 / (1 + 4 * Math.max(0, distance - ZOMBIE.hold)),
  }
}

/** Air displaced by the forearm, with a shorter rasp from the loose cuff.
 * Both swell towards the middle of the pass. Contact has its own thud. */
export function swipeNoise(sr: number, seed: number) {
  const random = seeded(seed)
  const air = bandNoise(random, sr, 90, 470), cloth = bandNoise(random, sr, 950, 4200)
  const data = new Float32Array(Math.round(length * sr))
  for (let i = 0; i < data.length; i++) {
    const swell = Math.sin(Math.PI * i / data.length) ** 3
    data[i] = swell * (air() + 0.18 * swell * cloth())
  }
  return normalize(data, 0.56)
}

export const swipeRate = (pass: SwipePass) => length / pass.seconds
