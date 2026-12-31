// The war going on round the wearer's trench: a director that decides when a
// shell comes in, when a machine gun sweeps the parapet, when an officer blows
// his whistle down the line, when someone shouts, and when a flare goes up.
// Plain numbers, no three and no page, so node tests it. modules/battle.ts
// steps it each frame and broadcasts what happens; the sound, flare, smoke and
// shell-fall modules each listen for their part.
//
// Metres and seconds, the world frame of the repeating front (assault.ts): Y
// up, the enemy lies toward -X, every line runs along Z and repeats each PITCH
// metres along X, so the wearer's own line is wherever localX() is near zero.
// Broad overcast daylight throughout: nothing here darkens the picture.
import { seeded } from '../bodycam-trial/foley.ts'
import { localX } from './assault.ts'

/** Broadcast on window as a CustomEvent<BattleEvent>. */
export const BATTLE_EVENT = 'bodycam-trench:battle'

export type Tempo = 'lull' | 'stir' | 'barrage'

/** Heard before it lands: the whistle of a shell's last seconds. The flight
 * times are fixed so each has a whistle of exactly that length. */
export const WHISTLE_FLIGHTS = [1.35, 1.9, 2.6] as const

export interface Round {
  /** Seconds after the burst starts. */
  delay: number
  /** Where the round passes closest (a crack overhead) or strikes (the parapet). */
  x: number; y: number; z: number
  strike: boolean
  /** It skips off something and whines away. */
  ricochet: boolean
}

export type BattleEvent =
  | { kind: 'incoming'; id: number; x: number; z: number; flight: number; variant: number; strength: number }
  | { kind: 'blast'; id: number; x: number; z: number; distance: number; strength: number }
  | { kind: 'burst'; gunX: number; gunZ: number; distance: number; rounds: Round[] }
  | { kind: 'whistle'; x: number; z: number; long: boolean }
  | { kind: 'shout'; x: number; z: number; urgency: number }
  | { kind: 'flare'; id: number; flare: Flare }
  | { kind: 'tempo'; tempo: Tempo }

/** A Very light: fired from the ground, climbs, then hangs and burns. */
export interface Flare {
  x: number; z: number
  /** Where it reaches the top of its climb, and how high. */
  apexX: number; apexZ: number; apex: number
  climb: number
  burn: number
  /** Sinking under its little parachute (m/s), and drifting with the wind. */
  sink: number
  driftX: number; driftZ: number
  /** By day most are signals, red or green, with some white. */
  tint: 'white' | 'red' | 'green'
  /** How it swings, so no two hang the same. */
  swing: number
}

export const TEMPO = {
  /** Seconds each spell lasts, [min, max]. */
  length: { lull: [18, 34], stir: [24, 46], barrage: [14, 26] } as Record<Tempo, [number, number]>,
  /** How hard things are going, 0..1, in each spell. */
  intensity: { lull: 0.16, stir: 0.5, barrage: 1 } as Record<Tempo, number>,
  /** Seconds for the intensity to follow the tempo. */
  ease: 6,
  /** Nothing lands near in the first seconds: let the player find their feet. */
  grace: 7,
  /** The first flare goes up early, so the light is shown once without waiting. */
  firstFlare: 3.5,
}

/** Events a second at intensity k (0..1). */
export function rates(k: number) {
  const q = Math.min(1, Math.max(0, Number.isFinite(k) ? k : 0))
  return {
    shell: 0.012 + 0.085 * q * q,
    burst: 0.02 + 0.075 * q,
    whistle: 0.006 + 0.02 * q,
    shout: 0.035 + 0.09 * q,
    // By day a Very light is a signal, not a lamp: now and then, more in an attack.
    flare: 0.012 + 0.022 * q,
  }
}

/** Shells land out in the open: never in the trench, never closer than this. */
export const NEAREST_SHELL = 22
export const FARTHEST_SHELL = 95

/** Shells never land closer than this (m, across the line) to any trench of the
 * repeating front: ours, the one being crossed to, or the one behind. */
export const TRENCH_CLEAR = 7

/** A landing spot `distance` from the listener, out over no man's land (-X)
 * or behind the line (+X), never in a trench. */
export function shellSpot(random: () => number, x: number, z: number, distance = NEAREST_SHELL + random() * (FARTHEST_SHELL - NEAREST_SHELL)) {
  const behind = random() < 0.3
  // Mostly out in front and along the line, a few dropping short behind.
  const spread = (random() - 0.5) * (behind ? 1.6 : 2.2)
  const bearing = (behind ? 0 : Math.PI) + spread
  let sx = x + Math.cos(bearing) * distance
  const sz = z + Math.sin(bearing) * distance
  // Keep well clear of every line along the front: move it out into the open
  // ground beside the nearest trench, on the side away from the listener, so
  // it never comes closer than it was.
  const local = localX(sx)
  if (Math.abs(local) < TRENCH_CLEAR) {
    const side = sx >= x ? 1 : -1
    sx += side * (TRENCH_CLEAR + random() * 5) - local
  }
  return { x: sx, z: sz, distance: Math.hypot(sx - x, sz - z) }
}

/** A machine gun traversing along the parapet: rounds every ~0.1 s, sweeping
 * along z, a few into the sandbags, the rest cracking overhead. The parapet is
 * the nearest line's (the wearer's own, or the one they are crossing to). */
export function sweep(random: () => number, x: number, z: number): { gunX: number; gunZ: number; distance: number; rounds: Round[] } {
  const origin = x - localX(x)
  const gunX = origin - 160 - random() * 220, gunZ = z + (random() - 0.5) * 260
  const count = 5 + Math.floor(random() * 16)
  const cyclic = 0.085 + random() * 0.035
  const from = z + (random() - 0.5) * 30, way = random() < 0.5 ? -1 : 1
  const pace = 1.4 + random() * 2.2 // metres along the trench per round
  const high = random() < 0.35 // some guns fire high and every round goes over
  const rounds: Round[] = []
  for (let i = 0; i < count; i++) {
    const rz = from + way * pace * i + (random() - 0.5) * 1.2
    const strike = !high && random() < 0.42
    rounds.push({
      delay: i * cyclic + (random() - 0.5) * 0.02,
      // Strikes go into the front of the parapet; misses pass a metre or two over the trench.
      x: origin + (strike ? -1.2 - random() * 0.25 : -0.6 + random() * 3.2),
      y: strike ? 2.08 + random() * 0.5 : 2.75 + random() * 1.8,
      z: rz,
      strike,
      ricochet: random() < (strike ? 0.08 : 0.04),
    })
  }
  return { gunX, gunZ, distance: Math.hypot(gunX - x, gunZ - z), rounds }
}

/** A Very light somewhere along the front. Mostly the enemy's, fired out over
 * no man's land, and mostly well up or down the line: from the bottom of a
 * trench the parapet hides anything out to the side, so the ones seen are the
 * ones that hang over the far end of the bay. By day it reads as a small hard
 * star and a smoke trail against the cloud, a signal to the guns. */
export function flareShot(random: () => number, x: number, z: number): Flare {
  const ours = random() < 0.25
  const along = (random() < 0.7 ? -1 : 1) * (70 + random() * 170)
  const fx = ours ? x + 3 + random() * 12 : x - 25 - random() * 90
  const fz = z + along
  // It climbs out over no man's land, toward the other side.
  const reach = 15 + random() * 25
  const roll = random()
  return {
    x: fx, z: fz,
    apexX: fx + (ours ? -reach : reach * 0.5), apexZ: fz + (random() - 0.5) * 20,
    apex: 40 + random() * 35,
    climb: 1.6 + random() * 0.9,
    burn: 8 + random() * 6,
    sink: 1.4 + random() * 1.4,
    driftX: 0.8 + random() * 1.2, driftZ: (random() - 0.5) * 1.6,
    tint: roll < 0.4 ? 'white' : roll < 0.72 ? 'red' : 'green',
    swing: random() * Math.PI * 2,
  }
}

/** A voice somewhere along the line: our trench or the next bay along. */
function lineSpot(random: () => number, x: number, z: number, near: number, far: number) {
  const along = (near + random() * (far - near)) * (random() < 0.5 ? -1 : 1)
  return { x: x + (random() - 0.5) * 3, z: z + along }
}

export interface Listener {
  x: number; z: number
  /** 0..1: how hot it is round the wearer right now (an attack going over
   * raises the whole front's fire for as long as it lasts). */
  heat?: number
}

export function createBattle(seed = 1916) {
  const random = seeded(seed)
  const between = ([lo, hi]: [number, number]) => lo + random() * (hi - lo)
  let tempo: Tempo = 'stir'
  let spell = between([16, 24])
  let intensity = TEMPO.intensity.lull
  let time = 0, id = 0, flared = false, forcedShell = false
  const pending: { id: number; x: number; z: number; strength: number; at: number }[] = []
  // Time to the next of each, drawn from an exponential at the current rate.
  const next = { shell: 0, burst: 0, whistle: 0, shout: 0, flare: 0 }
  const draw = (rate: number) => -Math.log(1 - random() * 0.999) / Math.max(1e-4, rate)
  const start = rates(intensity)
  for (const k of Object.keys(next) as (keyof typeof next)[]) next[k] = draw(start[k])
  next.shell = Math.max(next.shell, TEMPO.grace + 2 + random() * 6)

  function nextTempo(): Tempo {
    if (tempo === 'barrage') return 'stir'
    if (tempo === 'lull') return 'stir'
    return random() < 0.55 ? 'barrage' : 'lull'
  }

  return {
    get tempo() { return tempo },
    get intensity() { return intensity },
    get time() { return time },
    /** Make one of these happen on the next step (checks and demos). */
    force(kind: keyof typeof next) {
      next[kind] = 0
      if (kind === 'shell') forcedShell = true
      if (kind === 'flare') flared = true
    },
    /** Shells in the air right now. */
    get incoming() { return pending.length },
    step(dt: number, at: Listener): BattleEvent[] {
      const out: BattleEvent[] = []
      if (!(dt > 0)) return out
      dt = Math.min(dt, 0.25)
      time += dt
      spell -= dt
      if (spell <= 0) {
        tempo = nextTempo()
        spell = between(TEMPO.length[tempo])
        out.push({ kind: 'tempo', tempo })
        // A barrage starts with the officers' whistles and men shouting to stand to.
        if (tempo === 'barrage') {
          next.whistle = Math.min(next.whistle, 0.4 + random() * 1.2)
          next.shout = Math.min(next.shout, 0.8 + random())
        }
      }
      const heat = Math.min(1, Math.max(0, at.heat ?? 0)) || 0
      const target = Math.max(TEMPO.intensity[tempo], heat)
      intensity += (target - intensity) * (1 - Math.exp(-dt / TEMPO.ease))
      const r = rates(intensity)

      // Shells already in the air land when their time comes.
      for (let i = pending.length - 1; i >= 0; i--) {
        const p = pending[i]
        if (time < p.at) continue
        pending.splice(i, 1)
        out.push({ kind: 'blast', id: p.id, x: p.x, z: p.z, distance: Math.hypot(p.x - at.x, p.z - at.z), strength: p.strength })
      }

      next.shell -= dt
      if (next.shell <= 0) {
        next.shell = draw(r.shell)
        if (time > TEMPO.grace || forcedShell) {
          forcedShell = false
          const spot = shellSpot(random, at.x, at.z)
          const variant = Math.floor(random() * WHISTLE_FLIGHTS.length) % WHISTLE_FLIGHTS.length
          const flight = WHISTLE_FLIGHTS[variant]
          const strength = 0.55 + random() * 0.45
          const shell = { id: ++id, x: spot.x, z: spot.z, strength, at: time + flight }
          pending.push(shell)
          out.push({ kind: 'incoming', id: shell.id, x: spot.x, z: spot.z, flight, variant, strength })
        }
      }
      next.burst -= dt
      if (next.burst <= 0) {
        next.burst = draw(r.burst)
        out.push({ kind: 'burst', ...sweep(random, at.x, at.z) })
      }
      next.whistle -= dt
      if (next.whistle <= 0) {
        next.whistle = draw(r.whistle)
        out.push({ kind: 'whistle', ...lineSpot(random, at.x, at.z, 14, 70), long: random() < 0.6 })
      }
      next.shout -= dt
      if (next.shout <= 0) {
        next.shout = draw(r.shout)
        out.push({ kind: 'shout', ...lineSpot(random, at.x, at.z, 6, 55), urgency: Math.min(1, intensity + random() * 0.4) })
      }
      next.flare -= dt
      if (!flared && time >= TEMPO.firstFlare) {
        flared = true
        next.flare = 0
      }
      if (next.flare <= 0 && flared) {
        next.flare = draw(r.flare)
        out.push({ kind: 'flare', id: ++id, flare: flareShot(random, at.x, at.z) })
      }
      return out
    },
  }
}
export type Battle = ReturnType<typeof createBattle>
