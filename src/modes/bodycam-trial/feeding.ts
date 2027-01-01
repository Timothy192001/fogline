// The first zombie is on its knees over a body when the recording starts.
// Metres and seconds. No three or Web Audio import, so node can test it.
import { band, level, seeded } from './foley.ts'

export const FEED = {
  /** From one mouthful to the next. */
  cycle: 2.3,
  /** When the flesh gives, as a fraction of the cycle. */
  tears: 0.36,
  /** Seconds of light it ignores that a lurker with nothing to eat would not. */
  engrossed: 2.6,
  /** After that, seconds of light before it stops and lifts its head. */
  notice: 0.9,
  /** Seconds to get up. It cannot walk or turn its hips until it is halfway. */
  rise: 0.95,
} as const

const clamp = (v: number) => Math.min(1, Math.max(0, v))
const ease = (t: number, a: number, b: number) => {
  const x = clamp((t - a) / (b - a))
  return x * x * (3 - 2 * x)
}

export interface Feed {
  /** 1 on its knees, 0 on its feet. */
  down: number
  /** 0 with its face in the body, 1 listening with its head up. */
  alert: number
  phase: number
}

export const makeFeed = (): Feed => ({ down: 0, alert: 0, phase: 0 })

export function kneel(o: Feed) {
  Object.assign(o, { down: 1, alert: 0, phase: 0 })
}

/** Returns true on the step it tears a mouthful off. `lit` is the lurker's. */
export function feed(o: Feed, lurking: boolean, lit: number, dt: number): boolean {
  if (dt <= 0 || o.down <= 0) return false
  if (!lurking) o.down = Math.max(0, o.down - dt / FEED.rise)
  const disturbed = !lurking || lit > FEED.notice
  o.alert += ((disturbed ? 1 : 0) - o.alert) * (1 - Math.exp(-(disturbed ? 9 : 3) * dt))
  if (disturbed) return false
  const from = o.phase
  o.phase += dt / FEED.cycle
  const tore = from < FEED.tears && o.phase >= FEED.tears
  o.phase %= 1
  return tore
}

/** Still on its knees: the hips stay where they are. */
export const rooted = (o: Feed) => o.down > 0.5

/** What the body does with a mouthful. `dip` is the face going down, `pull`
 * the haul back until it gives, `chew` the jaw working as it sits up. */
export function mouthful({ phase, alert }: Feed) {
  const busy = 1 - alert
  const pull = ease(phase, 0.2, FEED.tears) * (1 - ease(phase, FEED.tears, FEED.tears + 0.12))
  return {
    dip: busy * (1 - ease(phase, 0.26, 0.5) + ease(phase, 0.84, 1)),
    // It worries at the flesh, faster as it starts to go.
    pull: busy * pull * (0.8 + 0.2 * Math.sin(phase * FEED.cycle * 42)),
    chew: busy * ease(phase, 0.48, 0.56) * (1 - ease(phase, 0.8, 0.88)) * Math.sin(phase * FEED.cycle * 17),
  }
}

/** Radii round a spill, 1 at most: runs between the tiles, never a circle. */
export function seededEdge(count: number, seed = 19): number[] {
  const random = seeded(seed)
  const waves = [2, 3, 5, 8].map(n => ({ n, size: 0.3 / n + 0.02, phase: 6.3 * random() }))
  const edge = Array.from({ length: count }, (_, i) =>
    1 + waves.reduce((sum, { n, size, phase }) => sum + size * Math.sin(n * 2 * Math.PI * i / count + phase), 0))
  const most = Math.max(...edge)
  return edge.map(r => r / most)
}

/** Wet cloth and gristle giving way, then a few open-mouthed chews. */
export function tearSound(sr: number, seed: number): Float32Array {
  const random = seeded(seed), length = Math.round(1.25 * sr)
  const d = new Float32Array(length)
  const wet = band(random, sr, 260, 1500), rip = band(random, sr, 900, 4200)
  // A rip is a run of small snaps, each quicker than the last.
  const snaps: number[] = []
  for (let t = 0.01, gap = 0.034; t < 0.24; t += gap, gap *= 0.86 + 0.1 * random()) {
    snaps.push(t)
    if (gap < 0.006) gap = 0.006
  }
  const chews = [0.44, 0.7, 0.95].map(t => t + 0.05 * random())
  let snap = 0
  for (let i = 0; i < length; i++) {
    const t = i / sr
    while (snap + 1 < snaps.length && snaps[snap + 1] <= t) snap++
    const since = t - snaps[snap]
    let grit = since >= 0 ? Math.exp(-since * 260) * (1 - ease(t, 0.2, 0.3)) : 0
    let slop = 0.5 * ease(t, 0, 0.05) * (1 - ease(t, 0.2, 0.36))
    for (const at of chews) {
      const u = t - at
      if (u < 0 || u > 0.16) continue
      slop += 0.55 * Math.sin(Math.PI * u / 0.16) ** 2
      grit += 0.2 * Math.exp(-(((u - 0.1) / 0.008) ** 2)) // lips parting
    }
    d[i] = rip() * grit + wet() * slop
  }
  return level(d, 0.8)
}
