// When each trial sound happens, and the ones made by code. Metres, seconds
// and radians. No three or Web Audio import, so node can test it.
export const FOLEY = {
  strideLength: 1.8, // one left + right cycle, as the chest camera's walk bob
  sprintAt: 2.1, // faster than any shamble, slower than any run
  clawAt: 1.25,
  dragStep: 0.58, // ground covered per foot at a shamble, and at a run
  runStep: 1.05,
} as const

type Random = () => number

export function seeded(seed: number): Random {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), a | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Feet that landed between two stride distances (0 and 1 alternate). The
 * camera is at the bottom of its bob 3/8 and 7/8 of the way through a cycle. */
export function footfalls(from: number, to: number): number[] {
  const half = FOLEY.strideLength / 2, first = 0.75
  const landed: number[] = []
  for (let n = Math.floor(from / half - first) + 1; n <= to / half - first; n++) landed.push(((n % 2) + 2) % 2)
  return landed
}

export type ReloadCue = 'reach' | 'release' | 'clatter' | 'seat' | 'slide'

/** Fractions of the reload, matched to the pistol's hands: the magazine
 * starts to move at 0.16, reaches the floor by 0.5, the next seats by 0.72,
 * and the slide runs home at 0.76. */
const RELOAD: [at: number, cue: ReloadCue][] = [
  [0.03, 'reach'], [0.16, 'release'], [0.5, 'clatter'], [0.7, 'seat'], [0.77, 'slide'],
]

/** Cues in (from, to]. The slide only runs if the pistol was shot dry. */
export function reloadCues(from: number, to: number, empty: boolean): ReloadCue[] {
  return RELOAD.filter(([at, cue]) => at > from && at <= to && (empty || cue !== 'slide')).map(([, cue]) => cue)
}

export type Cry = 'idle' | 'groan' | 'screech' | 'attack' | 'pain' | 'die'
export type ThroatCue = Cry | 'drag' | 'step' | 'run' | 'fall'

/** What can be heard of one zombie, worked out from how its body moves. */
export interface Throat {
  alive: boolean
  x: number
  z: number
  speed: number
  running: boolean
  ground: number
  foot: number
  /** Seconds until it next feels like making a noise. */
  wait: number
  /** Set by a shot, used up by the next update. */
  hit: 'head' | 'body' | null
  /** Track motion only between death and the first torso contact. */
  fall?: { age: number; hip?: Drop; chest?: Drop }
}

export const makeThroat = (): Throat =>
  ({ alive: false, x: 0, z: 0, speed: 0, running: false, ground: 0, foot: 0, wait: 1, hit: null })

export function hearZombie(o: Throat, now: { x: number; z: number; alive: boolean }, distance: number,
  dt: number, random: Random): ThroatCue[] {
  if (dt <= 0) return []
  const cues: ThroatCue[] = []
  const moved = Math.hypot(now.x - o.x, now.z - o.z)
  const arrived = now.alive && (!o.alive || moved > 1) // stood up again somewhere else
  const died = o.alive && !now.alive
  const hit = o.hit
  Object.assign(o, { x: now.x, z: now.z, alive: now.alive, hit: null })
  if (arrived) {
    o.fall = undefined
    Object.assign(o, { speed: 0, running: false, ground: 0, wait: 0.6 + 2 * random() })
    return cues
  }
  // A head shot ends it without a sound but the body landing.
  if (died) {
    o.fall = { age: 0 }
    return hit === 'head' ? ['fall'] : ['die', 'fall']
  }
  if (!now.alive) return cues

  o.speed += (moved / dt - o.speed) * (1 - Math.exp(-14 * dt))
  o.ground += moved
  o.wait -= dt
  if (o.ground >= (o.running ? FOLEY.runStep : FOLEY.dragStep)) {
    o.ground = 0
    o.foot ^= 1
    cues.push(o.running ? 'run' : o.foot ? 'step' : 'drag') // one good leg
  }

  const charged = !o.running && o.speed > FOLEY.sprintAt
  if (charged) o.running = true
  else if (o.speed < FOLEY.sprintAt * 0.6) o.running = false
  if (hit) {
    cues.push('pain')
    o.wait = 0.9 + random()
  } else if (charged) {
    cues.push('screech')
    o.wait = 1.2 + random()
  } else if (o.wait <= 0) {
    const close = distance < FOLEY.clawAt, still = o.speed < 0.12
    cues.push(close ? 'attack' : o.running ? 'screech' : still ? 'idle' : 'groan')
    o.wait = close ? 0.7 + 0.7 * random() : (still ? 4.5 : 2.6) + 3 * random()
  }
  return cues
}

interface Point { x: number; y: number; z: number }

interface Drop { height: number; velocity: number; speed?: number }

/** Downward speed in m/s. The ragdoll steps at 60 Hz, so a fast display
 * sees repeated poses and a slow frame can include the stop at the floor.
 * Filter twice over 50 ms to keep the approach rather than that last delta. */
function descent(drop: Drop | undefined, joint: Point | undefined, dt: number): Drop | undefined {
  if (!joint) return
  if (!drop) return { height: joint.y, velocity: 0 }
  const blend = 1 - Math.exp(-dt / 0.05)
  drop.velocity += ((drop.height - joint.y) / dt - drop.velocity) * blend
  drop.speed ??= 0
  drop.speed += (drop.velocity - drop.speed) * blend
  drop.height = joint.y
  return drop
}

/** The root stays where the shot landed. The hips and chest travel with
 * the body. Use their ragdoll radii, allowing 25 mm for the posed spine. */
export function bodyLanding(o: Throat, dt: number, root: Point, pelvis?: Point, chest?: Point) {
  const fall = o.fall
  if (!fall || dt <= 0) return
  fall.age += dt
  const hipGap = pelvis ? pelvis.y - root.y - 0.11 : Infinity
  const chestGap = chest ? chest.y - root.y - 0.12 : Infinity
  const first = hipGap < chestGap ? 'hip' : 'chest'
  const contact = first === 'hip' ? pelvis : chest
  // At low frame rates the joint may have been resting for most of the
  // contact frame. Keep the approach speed from just before it as well.
  const before = fall[first]?.speed ?? 0
  fall.hip = descent(fall.hip, pelvis, dt)
  fall.chest = descent(fall.chest, chest, dt)
  // Keep the old timing for rigs without bones. Bound the wait if the
  // ragdoll cannot start or gets caught before reaching the floor.
  const grounded = Math.min(hipGap, chestGap) <= 0.025
  if (!grounded && fall.age < (contact ? 1.6 : 0.42)) return
  // Only the joint that landed drives the thud. A slow slump still makes
  // some noise, and a hard fall never exceeds the original recording level.
  const speed = fall[first]?.speed
  const gain = grounded && speed !== undefined ? Math.min(1, 0.35 + 0.25 * Math.max(0, before, speed)) : 1
  o.fall = undefined
  const { x, z } = contact ?? root
  return { x, y: root.y + 0.02, z, gain }
}

export type Vec = readonly [number, number, number]

/** Distance along a unit ray to its closest approach to a segment, or null if
 * that is outside the radius or behind the start. */
export function rayNear(from: Vec, way: Vec, a: Vec, b: Vec, radius: number): number | null {
  const u = b.map((v, i) => v - a[i]), w = a.map((v, i) => v - from[i])
  const dot = (p: ArrayLike<number>, q: ArrayLike<number>) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2]
  const uu = dot(u, u), ud = dot(u, way), uw = dot(u, w), dw = dot(way, w)
  const det = uu - ud * ud
  const s = det > 1e-9 ? Math.min(1, Math.max(0, (ud * dw - uw) / det)) : 0
  const t = dw + s * ud
  return t > 0 && Math.hypot(...w.map((v, i) => v + s * u[i] - t * way[i])) <= radius ? t : null
}

/** Seconds. Played faster or slower to fit the breath. */
export const BREATH_LENGTH = 0.9

const seconds = (sr: number, t: number) => new Float32Array(Math.ceil(sr * t))

export function level(d: Float32Array, peak: number) {
  let most = 0
  for (const v of d) most = Math.max(most, Math.abs(v))
  if (most > 0) for (let i = 0; i < d.length; i++) d[i] *= peak / most
  // Never end on a step, however short the sound.
  const fade = Math.min(d.length, 64)
  for (let i = 0; i < fade; i++) d[d.length - 1 - i] *= i / fade
  return d
}

/** Noise between two corner frequencies (one pole each side). */
export function band(random: Random, sr: number, low: number, high: number) {
  const a = 1 - Math.exp(-2 * Math.PI * high / sr), b = 1 - Math.exp(-2 * Math.PI * low / sr)
  let y = 0, base = 0
  return () => {
    y += a * (random() * 2 - 1 - y)
    base += b * (y - base)
    return y - base
  }
}

/** Short dry report for shots fired before the recordings arrive. The mic
 * already supplies clipping and the room tail. Prepare this at startup so
 * pulling the trigger never waits for a download or synthesizes a buffer. */
export function pistolBurst(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = seconds(sr, 0.32)
  const crack = band(random, sr, 1500, 8000), body = band(random, sr, 95, 580)
  const fast = Math.exp(-1 / (0.008 * sr)), slow = Math.exp(-1 / (0.059 * sr))
  let attack = 1, weight = 1.6
  for (let i = 0; i < d.length; i++) {
    d[i] = crack() * attack + body() * weight
    attack *= fast
    weight *= slow
  }
  return level(d, 0.95)
}

/** A boot on wet, gritty tile: heel, then the sole slapping down, then grit. */
export function bootStep(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = seconds(sr, 0.24)
  const slap = 0.052 + 0.03 * random(), body = 78 + 16 * random(), knock = 260 + 90 * random()
  const crack = band(random, sr, 700, 4200), scuff = band(random, sr, 1500, 6500)
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, s = t - slap
    d[i] = 0.9 * Math.exp(-t / 0.022) * Math.sin(2 * Math.PI * body * t)
      + 0.32 * Math.exp(-t / 0.011) * Math.sin(2 * Math.PI * knock * t)
      + 1.5 * Math.exp(-t / 0.005) * crack()
    if (s > 0) d[i] += 0.42 * Math.exp(-s / 0.016) * Math.sin(2 * Math.PI * body * 1.35 * s) + 0.8 * Math.exp(-s / 0.03) * scuff()
  }
  for (let n = 0; n < 9; n++) {
    const at = Math.floor((slap + 0.12 * random() ** 1.5) * sr), size = 0.1 + 0.22 * random()
    for (let i = 0; i < sr * 0.0022 && at + i < d.length; i++) {
      d[at + i] += size * (random() * 2 - 1) * Math.exp(-i / (sr * 0.0006))
    }
  }
  return level(d, 0.8)
}

/** The harness and jacket rubbing on the microphone they carry. */
export function rustle(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = seconds(sr, 0.26 + 0.12 * random())
  const cloth = band(random, sr, 500, 3600), folds = 3 + 3 * random(), phase = 6 * random()
  for (let i = 0; i < d.length; i++) {
    const t = i / d.length
    d[i] = cloth() * Math.sin(Math.PI * t) ** 1.6 * (0.55 + 0.45 * Math.sin(2 * Math.PI * folds * t + phase))
  }
  return level(d, 0.5)
}

/** Breath close under the wearer's chin. In is thin and hissing and stops
 * short. Out is lower, starts at once and trails away. */
export function gasp(sr: number, seed: number, way: 'in' | 'out'): Float32Array {
  const random = seeded(seed), d = seconds(sr, BREATH_LENGTH), out = way === 'out'
  const throat = out ? band(random, sr, 260, 1500) : band(random, sr, 900, 3400)
  const teeth = band(random, sr, 2600, 7000), flutter = 5 + 4 * random(), phase = 6 * random()
  for (let i = 0; i < d.length; i++) {
    const t = i / d.length
    const swell = out ? Math.min(1, t / 0.09) * (1 - t) ** 1.7 : Math.min(1, t / 0.5) ** 1.4 * Math.min(1, (1 - t) / 0.16)
    d[i] = (throat() + (out ? 0.22 : 0.4) * teeth()) * swell * (1 + 0.16 * Math.sin(2 * Math.PI * flutter * t + phase))
  }
  return level(d, 0.5)
}

/** A drop into standing water: the note climbs as the bubble closes. */
export function drip(sr: number, seed: number): Float32Array {
  const random = seeded(seed), d = seconds(sr, 0.16), base = 720 + 620 * random()
  let phase = 0
  for (let i = 0; i < d.length; i++) {
    const t = i / sr
    phase += 2 * Math.PI * base * (1 + 5 * t) / sr
    d[i] = Math.sin(phase) * Math.exp(-t / 0.026) * Math.min(1, t / 0.0015)
  }
  return level(d, 0.6)
}

/** Echo of a hard, narrow corridor: walls slapping back and forth a few
 * metres apart, the far doors answering, and a tail that dulls as it dies. */
export function hallEcho(sr: number, seed: number, length = 1.7): Float32Array {
  const random = seeded(seed), d = seconds(sr, length)
  for (let t = 0.0065 + 0.003 * random(), k = 1; t < 0.24; t += 0.0118 + 0.0035 * random(), k *= 0.83) {
    d[Math.floor(t * sr)] += k * (random() < 0.5 ? -1 : 1)
  }
  for (const [t, k] of [[0.037, 0.5], [0.071, 0.4], [0.108, 0.24]]) d[Math.floor((t + 0.004 * random()) * sr)] += k
  let y = 0
  for (let i = 0; i < d.length; i++) {
    const t = i / sr
    const build = Math.min(1, t / 0.045)
    const x = d[i] + 0.16 * build * Math.exp(-t / 0.27) * (random() * 2 - 1)
    // Paint and tile keep the first slaps bright. Air takes the top off the rest.
    y += (1 - Math.exp(-2 * Math.PI * (900 + 5200 * Math.exp(-t / 0.2)) / sr)) * (x - y)
    d[i] = y
  }
  return level(d, 1)
}
