// What the zombies know, and what they do about it. A layer over zombieBrain:
// that file owns the gaits, the claws, the flinch and the fall; this one owns
// where a zombie is going and why. It hears shots and running feet, turns to
// the sound, walks to where it thinks the player was, loses them in the dark
// and searches, and in a group it spreads across the hall and takes turns.
//
// Metres, seconds and radians on the floor plane, heading 0 faces +Z like
// zombieBrain. No three import, so node can test it.
//
// Each frame runs in two halves around zombieBrain's advance():
//   director.update(senses, dt)      before: perceive, decide, set the gait
//   advance(zombie, viewer, ...)     zombieBrain, unchanged
//   director.after(zombie, senses, dt)  after: steer to this layer's goal
// The second half re-steers from the position the first half saved, so the
// base brain's pull straight at the player is replaced, not fought.
import { HALL, ZOMBIE, type Mode, type Zombie } from './zombieBrain.ts'

export const AI = {
  // Sight. How far a zombie makes out the player, by how lit the player is.
  darkSight: 3.2, // a shape in the dark
  lampSight: 6.8, // standing in a lamp's pool
  spillSight: 6, // the beam lighting the hall around them
  glareSight: 11.5, // looking into the lens
  glareCone: 0.8, // cosine off the beam's axis that still dazzles
  spillCone: 0.3,
  touch: 1.3, // felt rather than seen, any direction
  fov: -0.15, // cosine of the widest angle off its face it notices
  focus: 1.35, // a hunter's sight carries further than an idler's
  sightRate: 1.7, // awareness per second in plain view
  forget: 0.1, // awareness lost per second with nothing to go on
  // Sounds. The radius is where it fades to nothing.
  noise: {
    shot: { radius: 40, loud: 1 },
    struck: { radius: 14, loud: 0.8 },
    reload: { radius: 4.6, loud: 0.42 },
    sprint: { radius: 8.5, loud: 0.6 },
    walk: { radius: 2.8, loud: 0.3 },
    partner: { radius: 3.4, loud: 0.3 },
    stir: { radius: 60, loud: 0.22 },
  },
  stride: 0.78, // metres between the player's footfalls
  hush: 0.45, // slower than this makes no sound
  // Group.
  attackers: 2, // at the player's throat at once
  release: 1.75, // a zombie with a turn, this close, is zombieBrain's
  ring: 2.3, // the rest wait about this far off
  lane: 1.15, // either wall lane, off the centre line
  spread: 2.8, // metres over which a lane narrows back to the player
  lookahead: 2.1, // how far down its lane a zombie aims
  crowd: 1.45, // a zombie this near the player is in the way of others
  elbow: 0.8, // radians either side of one at the player that are taken
  slot: 0.85, // how close in a zombie aims for a free side
  lullAt: 0.75, // pressure that buys the player a breather
  pressureMax: 1.5,
  board: 25, // seconds the last loud noise brings newcomers
  quiet: [11, 18], // seconds of nothing before the hall stirs
} as const

export type Intent = 'idle' | 'alert' | 'investigate' | 'search' | 'hunt'
/** 'base' leaves the gait to zombieBrain's own rhythm. */
export type Gait = 'base' | 'idle' | 'walk' | 'run' | 'pause'
export type NoiseKind = keyof typeof AI.noise

/** The player as the zombies can know them. */
export interface Senses {
  x: number
  z: number
  /** Unit vector along the floor, the way the chest light points. */
  fx: number
  fz: number
  vx: number
  vz: number
  speed: number
  /** 0 in the dark, 1 under a lamp. */
  lamp: number
}

export interface Noise { kind: NoiseKind; x: number; z: number; radius: number; loud: number }

/** Fixed for a zombie's life. */
export interface Temper {
  reaction: number // seconds from a sound to moving
  hearing: number
  sight: number
  memory: number // seconds it keeps track of a player it cannot see
  patience: number // places it searches before giving up
  boldness: number // 0 to 1: runs to noises, rarely stops to listen
  flank: number // 0 to 1: prefers a wall lane
  creep: number // walking pace when it is not sure
  impatience: number // seconds it will wait its turn
  side: 1 | -1 // which wall it favours with nothing else to go on
}

export interface Mind {
  readonly temper: Temper
  readonly random: () => number
  intent: Intent
  gait: Gait
  /** Speed scale for the gait. */
  pace: number
  /** Body turn rate scale: an alerted zombie turns its head first. */
  turn: number
  /** Re-steer after zombieBrain's step. False hands it the whole step. */
  steer: boolean
  token: boolean
  holding: boolean
  holdFor: number
  surge: number
  /** Lower goes first for a turn at the player. */
  rank: number
  awareness: number
  /** Sight strength this frame, 0 to 1. */
  seen: number
  /** Last known position of the player, and the velocity they had. */
  lkpX: number
  lkpZ: number
  vx: number
  vz: number
  since: number
  lost: number
  react: number
  reactFull: number
  dwell: number
  leg: number
  points: number
  sweep: number
  /** No point chosen yet. */
  fresh: boolean
  /** A lurker posted where it was found. */
  anchored: boolean
  goalX: number
  goalZ: number
  lookX: number
  lookZ: number
  lane: number
  side: number
  distance: number
  // Bookkeeping around zombieBrain's step.
  mode: Mode
  owned: boolean
  primed: boolean
  px: number
  pz: number
  ph: number
  ps: number
  pl: number
  pkx: number
  pkz: number
}

export function generator(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), a | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
const ease = (t: number, a: number, b: number) => {
  const x = clamp((t - a) / (b - a), 0, 1)
  return x * x * (3 - 2 * x)
}
const between = (random: () => number, [low, high]: readonly [number, number]) => low + (high - low) * random()
/** Walkable, with room to turn. */
const inX = (x: number) => clamp(x, -HALL.x + 0.12, HALL.x - 0.12)
const inZ = (z: number) => clamp(z, HALL.far + 0.15, HALL.near - 0.15)

export function makeTemper(random: () => number): Temper {
  return {
    reaction: 0.22 + 0.63 * random(),
    hearing: 0.8 + 0.4 * random(),
    sight: 0.85 + 0.35 * random(),
    memory: 0.6 + 1 * random(),
    patience: 2 + Math.floor(3 * random()),
    boldness: random(),
    flank: random(),
    creep: 0.62 + 0.2 * random(),
    impatience: 1.2 + 2 * random(),
    side: random() < 0.5 ? -1 : 1,
  }
}

export function makeMind(seed: number): Mind {
  const random = generator(seed)
  return {
    temper: makeTemper(random), random,
    intent: 'idle', gait: 'idle', pace: 1, turn: 1, steer: false, token: false, holding: false, holdFor: 0, surge: 0, rank: 0,
    awareness: 0, seen: 0, lkpX: 0, lkpZ: 0, vx: 0, vz: 0, since: 0, lost: 0, react: 0, reactFull: 0,
    dwell: 0, leg: 0, points: 0, sweep: 0, fresh: true, anchored: false,
    goalX: 0, goalZ: 0, lookX: 0, lookZ: 0, lane: 0, side: 1, distance: Infinity,
    mode: 'waiting', owned: false, primed: false, px: 0, pz: 0, ph: 0, ps: 0, pl: 0, pkx: 0, pkz: 0,
  }
}

/** How lit a spot is by the lamps on the wall, 0 to 1. `range` is the light's cutoff. */
export function lampLight(x: number, z: number, lamps: readonly { x: number; z: number; range: number }[], count = lamps.length) {
  let most = 0
  for (let i = 0; i < count; i++) {
    const l = lamps[i]
    most = Math.max(most, ease(Math.hypot(x - l.x, z - l.z), l.range * 0.7, l.range * 0.2))
  }
  return most
}

/** How plainly a zombie can see the player, 0 to 1. Their own light gives them away
 * when it points this way; with it turned elsewhere they are a shape in the dark. */
export function sight(o: { x: number; z: number; heading: number }, s: Senses, scale = 1): number {
  const dx = s.x - o.x, dz = s.z - o.z, d = Math.hypot(dx, dz)
  if (d < AI.touch) return 1
  const face = (Math.sin(o.heading) * dx + Math.cos(o.heading) * dz) / d
  if (face < AI.fov) return 0
  // Down the beam from the lens to this zombie.
  const beam = -(s.fx * dx + s.fz * dz) / d
  let range = AI.darkSight + (AI.lampSight - AI.darkSight) * s.lamp
  if (beam > AI.glareCone) range = Math.max(range, AI.glareSight)
  else if (beam > AI.spillCone) range = Math.max(range, AI.spillSight)
  range *= scale
  if (d >= range) return 0
  return ease(face, AI.fov, 0.55) * ease(d, range, range * 0.55)
}

/** A loudness, 0 to 1, where this zombie stands. */
export function heard(o: { x: number; z: number }, n: Noise, hearing = 1) {
  const r = n.radius * hearing, d = Math.hypot(o.x - n.x, o.z - n.z)
  return d >= r ? 0 : n.loud * Math.sqrt(1 - d / r)
}

/** Each zombie hears a noise a little off where it was, worse the further and fainter. */
export function misplace(m: Mind, x: number, z: number, from: number, level: number) {
  const error = Math.min(2.2, from * (0.16 - 0.1 * level)) * Math.sqrt(m.random())
  const way = m.random() * Math.PI * 2
  m.lkpX = inX(x + Math.sin(way) * error)
  m.lkpZ = inZ(z + Math.cos(way) * error)
}

function become(m: Mind, intent: Intent) {
  if (m.intent === intent) return
  m.intent = intent
  m.since = m.dwell = m.leg = 0
  m.fresh = true
  m.turn = 1
  m.holding = false
  m.holdFor = 0
}

/** The step a zombie takes on hearing something it was not already chasing. */
function alarm(m: Mind, level: number) {
  m.reactFull = m.react = m.temper.reaction * (1.25 - 0.6 * level)
  become(m, 'alert')
  m.since = 0
  // A loud one close by sends the bold ones running.
  m.leg = level > 0.5 && m.temper.boldness > 0.45 ? 1.1 + 1.3 * m.random() : 0
}

/** Reacts to one noise. Returns true if it took notice. */
export function hear(m: Mind, o: Zombie, n: Noise): boolean {
  const level = heard(o, n, m.temper.hearing)
  if (level < 0.06) return false
  const from = Math.hypot(o.x - n.x, o.z - n.z)
  if (m.intent === 'hunt') {
    // It is already coming. The player's own noise keeps it on their trail.
    if (n.kind !== 'partner') m.lost = Math.min(m.lost, m.temper.memory * 0.5)
    return true
  }
  m.awareness = Math.min(0.95, m.awareness + 0.8 * level)
  misplace(m, n.x, n.z, from, level)
  // Already turned or walking: a fresh bearing, not a fresh start. A loud
  // one close by still sends a bold walker running.
  if (m.intent === 'alert') return true
  if (m.intent === 'investigate') {
    if (level > 0.5 && m.temper.boldness > 0.45 && m.leg <= 0) m.leg = 0.9 + m.random()
    return true
  }
  alarm(m, level)
  return true
}

/** Back on its feet in the hall. */
export function arrive(m: Mind, o: Zombie, s: Senses, board: { x: number; z: number; age: number } | null) {
  become(m, 'idle')
  m.token = m.holding = false
  m.awareness = 0
  m.lost = 0
  m.anchored = o.mode === 'lurk'
  if (m.anchored) return
  // Drawn by the last loud noise, else by the living in general. Never by
  // where the player exactly is: they have to be found.
  if (board && board.age < AI.board) misplace(m, board.x, board.z, 9, 0.3)
  else misplace(m, s.x, s.z, 16, 0)
  m.awareness = 0.4
  become(m, 'investigate')
}

/** Updates awareness and intent from what it sees. Sets goal, look and gait. */
export function think(m: Mind, o: Zombie, s: Senses, dt: number) {
  m.since += dt
  m.distance = Math.hypot(s.x - o.x, s.z - o.z)
  const hunting = m.intent === 'hunt'
  const seen = m.seen = sight(o, s, m.temper.sight * (hunting ? AI.focus : 1))
  if (seen > 0) m.awareness = Math.min(1, m.awareness + seen * AI.sightRate * (m.distance < 3 ? 1.6 : 1) * dt)
  else m.awareness = Math.max(0, m.awareness - AI.forget * (hunting ? 0.5 : 1) * dt)
  if (seen > 0 && (m.awareness >= 1 || hunting)) {
    become(m, 'hunt')
    m.lost = 0
  }
  m.turn = 1
  m.pace = 1

  switch (m.intent) {
    case 'idle': {
      if (seen > 0 && m.awareness > 0.35) {
        // Something moved over there.
        misplace(m, s.x, s.z, m.distance, 0.5)
        alarm(m, 0.3)
        break
      }
      m.lookX = o.x + Math.sin(o.heading)
      m.lookZ = o.z + Math.cos(o.heading)
      if (m.anchored) { m.gait = 'idle'; break }
      // Drift about the hall, standing a long while between.
      m.pace = m.temper.creep * 0.85
      if (m.dwell > 0) {
        m.dwell -= dt
        m.gait = 'idle'
        if (m.dwell <= 0) {
          m.goalX = inX(o.x + (m.random() * 2 - 1) * 1.4)
          m.goalZ = inZ(o.z + (m.random() * 2 - 1) * 3)
          m.gait = 'walk'
          m.fresh = false
        }
      } else if (m.fresh || Math.hypot(m.goalX - o.x, m.goalZ - o.z) < 0.6 || m.since > 14) {
        m.dwell = 2 + 3.5 * m.random()
        m.since = 0
        m.fresh = false
        m.gait = 'idle'
      } else m.gait = 'walk'
      break
    }
    case 'alert':
      // The head snaps round first, the body follows, then it goes.
      m.react -= dt
      m.gait = 'pause'
      m.turn = m.since < 0.4 * m.reactFull ? 0.08 : 0.75
      m.lookX = m.goalX = m.lkpX
      m.lookZ = m.goalZ = m.lkpZ
      if (m.react <= 0) {
        const leg = m.leg
        become(m, 'investigate')
        m.leg = leg
      }
      break
    case 'investigate': {
      m.goalX = m.lookX = m.lkpX
      m.goalZ = m.lookZ = m.lkpZ
      const away = Math.hypot(m.lkpX - o.x, m.lkpZ - o.z)
      if (m.leg > 0) {
        m.leg -= dt
        m.gait = 'run'
      } else if (m.dwell > 0) {
        m.dwell -= dt
        m.gait = 'pause'
      } else {
        m.gait = 'walk'
        // Purposeful, not creeping: it knows where it is going.
        m.pace = 0.86 + 0.14 * m.temper.boldness
        // Stops dead now and then to listen, the timid ones more.
        if (away > 1.5 && m.since > 1 && m.random() < 1 - Math.exp(-0.16 * (1.2 - m.temper.boldness) * dt)) m.dwell = 0.5 + 0.8 * m.random()
      }
      if (away < 0.7 || m.since > 12) {
        become(m, 'search')
        m.points = m.temper.patience
        m.dwell = 0.5 + 0.9 * m.random()
      }
      break
    }
    case 'search': {
      m.pace = m.temper.creep
      if (m.dwell > 0) {
        // Stands and listens, the head going side to side.
        m.dwell -= dt
        m.gait = 'pause'
        m.turn = 0.35
        m.sweep += dt * (1.6 + m.temper.boldness)
        const look = o.heading + 1.05 * Math.sin(m.sweep)
        m.lookX = o.x + Math.sin(look)
        m.lookZ = o.z + Math.cos(look)
        if (m.dwell <= 0) {
          if (m.points-- <= 0) {
            // Nothing. It loses interest, mostly.
            become(m, 'idle')
            m.awareness *= 0.3
            m.dwell = 1.5 + 2 * m.random()
            m.fresh = false
            break
          }
          // Somewhere near the last sighting, further along the way they were going.
          const ahead = 1.4 * m.random()
          const speed = Math.hypot(m.vx, m.vz) || 1
          m.goalX = inX(m.lkpX + (m.random() * 2 - 1) * 1.3 + (m.vx / speed) * ahead)
          m.goalZ = inZ(m.lkpZ + (m.random() * 2 - 1) * 1.8 + (m.vz / speed) * ahead)
          // Never a step on the spot: a walk that stops as it starts just stutters.
          const gx = m.goalX - o.x, gz = m.goalZ - o.z, gap = Math.hypot(gx, gz)
          if (gap < 1) {
            const way = gap > 0.05 ? Math.atan2(gx, gz) : o.heading + Math.PI * (m.random() - 0.5)
            m.goalX = inX(o.x + Math.sin(way) * 1.2)
            m.goalZ = inZ(o.z + Math.cos(way) * 1.2)
          }
          m.leg = 4
        }
        break
      }
      m.gait = 'walk'
      m.lookX = m.goalX
      m.lookZ = m.goalZ
      m.leg -= dt
      if (Math.hypot(m.goalX - o.x, m.goalZ - o.z) < 0.55 || m.leg <= 0) m.dwell = 0.7 + 1.1 * m.random()
      break
    }
    case 'hunt': {
      m.gait = 'base'
      m.lookX = s.x
      m.lookZ = s.z
      if (seen > 0) {
        m.lost = 0
        m.lkpX = s.x
        m.lkpZ = s.z
        m.vx = s.vx
        m.vz = s.vz
      } else {
        m.lost += dt
        if (m.lost < m.temper.memory) {
          // It saw which way they went.
          m.lkpX = s.x
          m.lkpZ = s.z
        } else {
          // Gone. It guesses on along their line, and walks to look.
          m.lkpX = inX(m.lkpX + m.vx * 0.9)
          m.lkpZ = inZ(m.lkpZ + m.vz * 0.9)
          become(m, 'investigate')
          m.awareness = Math.min(m.awareness, 0.9)
          m.goalX = m.lookX = m.lkpX
          m.goalZ = m.lookZ = m.lkpZ
          m.gait = 'walk'
        }
      }
      break
    }
  }
}

/** Sets mode and timer on the zombie so zombieBrain's step plays this gait,
 * and saves where it stood so the step can be re-steered. */
export function prepare(m: Mind, o: Zombie) {
  m.primed = true
  m.px = o.x
  m.pz = o.z
  m.ph = o.heading
  m.ps = o.speed
  m.pl = o.turnLead
  m.pkx = o.kx
  m.pkz = o.kz
  const busy = o.mode === 'claw' || o.mode === 'stagger'
  if (m.gait === 'base' || busy) {
    // Hand the rhythm back with a short beat, not the long hold this layer kept.
    // A lurk would never move: it twitches first, then comes.
    if (!busy && o.mode === 'lurk') {
      o.mode = 'freeze'
      o.timer = 0.6 * m.temper.reaction
    } else if (m.owned && !busy && o.timer > 1) o.timer = 0.12 + 0.55 * m.random()
    m.owned = false
    m.mode = o.mode
    return
  }
  m.owned = true
  const want: Mode = m.gait === 'idle' ? 'lurk' : m.gait === 'walk' ? 'shamble' : m.gait === 'run' ? 'sprint' : 'freeze'
  // A burst under way runs out on its own, unless it is meant to be waiting.
  if (!(want === 'shamble' && o.mode === 'sprint' && o.timer > 0 && !m.holding) && o.mode !== want) {
    o.mode = want
    if (want === 'lurk') o.lit = 0
  }
  if (o.mode !== 'lurk') o.timer = Math.max(o.timer, 1)
  m.mode = o.mode
}

/** Pushes it out of a circle, as zombieBrain does. */
function clear(o: Zombie, x: number, z: number, radius: number) {
  const dx = o.x - x, dz = o.z - z, d = Math.hypot(dx, dz)
  if (d >= radius || d < 1e-5) return
  o.x = x + (dx / d) * radius
  o.z = z + (dz / d) * radius
}

/** Re-steers zombieBrain's step toward this layer's goal. Returns true if it
 * moved the zombie, so the caller can move the model with it. */
export function correct(m: Mind, o: Zombie, s: Senses, others: readonly Zombie[], dt: number): boolean {
  if (!m.primed) return false
  m.primed = false
  if (dt <= 0) return false
  if (m.owned && o.mode !== m.mode) {
    // zombieBrain caught the player before this layer did: woken from a
    // lurk, a lunge from a walk, a claw or a bullet. Either way it knows.
    const noticed = o.mode === 'claw' || o.mode === 'stagger' || m.mode === 'lurk' || (m.mode === 'shamble' && o.mode === 'sprint')
    if (noticed) {
      become(m, 'hunt')
      m.awareness = 1
      m.lkpX = m.goalX = m.lookX = s.x
      m.lkpZ = m.goalZ = m.lookZ = s.z
      m.owned = false
    }
  }
  const mode = o.mode
  if (!m.steer || mode === 'claw' || mode === 'stagger' || mode === 'dead' || mode === 'waiting' || mode === 'lurk') return false

  const moving = mode === 'shamble' || mode === 'sprint', running = mode === 'sprint'
  const tx = moving ? m.goalX : m.lookX, tz = moving ? m.goalZ : m.lookZ
  const dist = Math.hypot(tx - m.px, tz - m.pz)
  const error = dist > 0.05 ? wrap(Math.atan2(tx - m.px, tz - m.pz) - m.ph) : 0
  const stray = moving ? clamp((dist - 1) / 3, 0, 1) * (running ? 0.25 : 0.45) * (Math.sin(o.weave) + 0.5 * Math.sin(2.3 * o.weave)) : 0
  const turn = error + stray * clamp(1.6 * Math.cos(error), 0, 1)
  const most = (running ? ZOMBIE.sprintTurn : ZOMBIE.walkTurn) * dt * (moving ? 1 : 0.8) * m.turn
  const step = clamp(turn, -most, most)
  const heading = wrap(m.ph + step)
  const drive = moving ? ease(Math.cos(error - step / 2), 0, 0.7) : 0
  let pace = running ? ZOMBIE.sprint * o.pace : mode === 'shamble' ? ZOMBIE.walk * o.pace * (1 + 0.55 * Math.sin(o.limp)) : 0
  pace *= m.pace
  if (m.intent !== 'hunt') pace *= clamp(dist / 0.6, 0.25, 1) // eases up on arriving
  const want = pace * drive
  const speed = m.ps + (want - m.ps) * (1 - Math.exp(-(want > m.ps ? 5 : 9) * dt))
  o.heading = heading
  o.speed = speed
  o.x = m.px + (Math.sin(heading) * speed + m.pkx) * dt
  o.z = m.pz + (Math.cos(heading) * speed + m.pkz) * dt

  for (const other of others) {
    if (other !== o && other.mode !== 'dead' && other.mode !== 'waiting') clear(o, other.x, other.z, ZOMBIE.space)
  }
  clear(o, s.x, s.z, ZOMBIE.hold)
  o.x = clamp(o.x, -HALL.x, HALL.x)
  o.z = clamp(o.z, HALL.far, HALL.near)

  // The face leads the shoulders toward whatever it is listening for.
  const look = Math.hypot(m.lookX - o.x, m.lookZ - o.z) > 0.05 ? wrap(Math.atan2(m.lookX - o.x, m.lookZ - o.z) - heading) : 0
  const lead = clamp(look, -0.68, 0.68)
  o.turnLead = m.pl + (lead - m.pl) * (1 - Math.exp(-14 * dt))
  return true
}

interface Board { x: number; z: number; age: number }

/** The hall's zombies as a group. Owns each one's Mind, the noises of this
 * frame, who gets a turn at the player and the pacing between rushes. */
export class EnemyDirector {
  readonly minds = new Map<Zombie, Mind>()
  readonly zombies: Zombie[] = []
  /** Rises with every hit taken. Past AI.lullAt the group backs off a while. */
  pressure = 0
  lull = 0
  readonly board: Board = { x: 0, z: 0, age: Infinity }
  private readonly noises: Noise[] = []
  private heard = 0
  private walked = 0
  private quiet = 0
  private stirIn: number
  private seed: number
  private readonly random: () => number
  private readonly ranked: Mind[] = []
  private readonly group: Zombie[] = []
  private readonly limit: number

  constructor(seed = 1, limit = 8) {
    this.seed = seed
    this.limit = limit
    this.random = generator(seed * 7919)
    this.stirIn = between(this.random, AI.quiet)
    for (let i = 0; i < 12; i++) this.noises.push({ kind: 'walk', x: 0, z: 0, radius: 0, loud: 0 })
  }

  /** Starts thinking for a zombie. Null if the hall is already full of minds. */
  adopt(o: Zombie): Mind | null {
    const known = this.minds.get(o)
    if (known) return known
    if (this.zombies.length >= this.limit) return null
    const m = makeMind(this.seed * 104729 + 31 * this.zombies.length + 7)
    this.minds.set(o, m)
    this.zombies.push(o)
    return m
  }

  forget(o: Zombie) {
    if (!this.minds.delete(o)) return
    this.zombies.splice(this.zombies.indexOf(o), 1)
  }

  /** A sound at a place this frame. Loud ones are remembered for newcomers. */
  noise(kind: NoiseKind, x: number, z: number, scale = 1) {
    if (this.heard >= this.noises.length) return
    const { radius, loud } = AI.noise[kind]
    const n = this.noises[this.heard++]
    n.kind = kind
    n.x = x
    n.z = z
    n.radius = radius * scale
    n.loud = loud
    if (kind === 'shot' || kind === 'struck') {
      this.board.x = x
      this.board.z = z
      this.board.age = 0
    }
  }

  /** A swipe landed. */
  struck(x: number, z: number) {
    this.pressure = Math.min(AI.pressureMax, this.pressure + 0.34)
    this.noise('struck', x, z)
  }

  /** The before half of a frame. */
  update(s: Senses, dt: number) {
    // A paused frame: nothing steps, and this frame's noises wait for the next.
    if (dt <= 0) {
      for (const o of this.zombies) this.minds.get(o)!.primed = false
      return
    }
    this.board.age += dt
    this.footfalls(s, dt)
    let busy = false
    for (const o of this.zombies) {
      const m = this.minds.get(o)!
      if (o.mode === 'waiting' || o.mode === 'dead') {
        m.primed = m.token = m.holding = m.steer = false
        m.mode = o.mode
        continue
      }
      // Put back in the hall since we last looked.
      if (m.mode === 'waiting' || m.mode === 'dead') arrive(m, o, s, this.board)
      for (let i = 0; i < this.heard; i++) hear(m, o, this.noises[i])
      think(m, o, s, dt)
      if (m.intent !== 'idle') busy = true
    }
    this.heard = 0
    this.stir(s, dt, busy)
    this.organise(s, dt)
    for (const o of this.zombies) {
      const m = this.minds.get(o)!
      if (o.mode !== 'waiting' && o.mode !== 'dead') prepare(m, o)
    }
  }

  /** The after half, once zombieBrain has stepped this zombie. */
  after(o: Zombie, s: Senses, dt: number): boolean {
    const m = this.minds.get(o)
    return m ? correct(m, o, s, this.zombies, dt) : false
  }

  /** The player's own feet, louder the faster they go. */
  private footfalls(s: Senses, dt: number) {
    if (s.speed < AI.hush) {
      this.walked = Math.min(this.walked, AI.stride * 0.5)
      return
    }
    this.walked += s.speed * dt
    if (this.walked < AI.stride) return
    this.walked -= AI.stride
    const run = ease(s.speed, 2, 3.3)
    const { walk, sprint } = AI.noise
    this.noise(run > 0.5 ? 'sprint' : 'walk', s.x, s.z, run > 0.5 ? 1 : (walk.radius + (sprint.radius - walk.radius) * run * 2) / walk.radius)
  }

  /** After a long quiet, something in the hall comes looking. */
  private stir(s: Senses, dt: number, busy: boolean) {
    this.quiet = busy ? 0 : this.quiet + dt
    if (this.quiet < this.stirIn) return
    this.quiet = 0
    this.stirIn = between(this.random, AI.quiet)
    let nearest: Zombie | undefined, best = Infinity
    for (const o of this.zombies) {
      if (o.mode === 'waiting' || o.mode === 'dead') continue
      const d = Math.hypot(o.x - s.x, o.z - s.z)
      if (d < best) { best = d; nearest = o }
    }
    if (!nearest) return
    const m = this.minds.get(nearest)!
    misplace(m, s.x, s.z, 14, 0)
    m.anchored = false
    alarm(m, AI.noise.stir.loud)
  }

  /** Turns at the player, holding back, and lanes so they do not come in file. */
  private organise(s: Senses, dt: number) {
    const { ranked, group } = this
    ranked.length = 0
    this.pressure = Math.max(0, this.pressure - 0.07 * dt)
    if (this.lull > 0) this.lull -= dt
    else if (this.pressure > AI.lullAt) {
      this.lull = 3 + 2 * this.random()
      this.pressure *= 0.5
    }
    const cap = this.lull > 0 ? 1 : AI.attackers
    let taken = 0
    for (const o of this.zombies) {
      const m = this.minds.get(o)!
      if (o.mode === 'waiting' || o.mode === 'dead') continue
      // Clawing, reeling from a hit, or already in arm's reach: it is on the
      // player whatever the count says, and zombieBrain would claw anyway.
      if (o.mode === 'claw' || o.mode === 'stagger' || Math.hypot(o.x - s.x, o.z - s.z) < ZOMBIE.reach + 0.25) {
        if (o.mode === 'claw') this.pressure = Math.min(AI.pressureMax, this.pressure + 0.05 * dt)
        if (m.intent !== 'hunt') { become(m, 'hunt'); m.awareness = 1 }
        m.token = true
        m.steer = m.holding = false
        taken++
        continue
      }
      m.steer = m.intent !== 'idle' || !m.anchored
      if (m.intent !== 'hunt') { m.token = m.holding = false; continue }
      if (m.surge > 0) m.surge -= dt
      // Insertion sort: three or four at most.
      // A turn already given is kept against a slightly nearer rival.
      m.rank = m.distance - (m.token ? 0.8 : 0) - (m.surge > 0 ? 3 : 0)
      let i = ranked.length
      ranked.push(m)
      while (i > 0 && ranked[i - 1].rank > m.rank) {
        ranked[i] = ranked[i - 1]
        i--
      }
      ranked[i] = m
    }
    for (const m of ranked) {
      m.token = taken < cap || (m.surge > 0 && taken < cap + 1 && this.lull <= 0)
      if (m.token) taken++
    }

    // Lanes: on each side of the player, the ones still coming spread over the
    // hall by where they already are, so their paths never cross. A lone one
    // keeps to the wall out of the light if it is the flanking sort.
    const dark = Math.abs(s.fx) > 0.12 ? -Math.sign(s.fx) : 0
    for (let side = -1; side <= 1; side += 2) {
      group.length = 0
      for (const o of this.zombies) {
        const m = this.minds.get(o)!
        if (m.intent !== 'hunt' || !m.steer || o.mode === 'waiting' || o.mode === 'dead') continue
        if ((o.z - s.z >= 0 ? 1 : -1) !== side) continue
        m.side = side
        let i = group.length
        group.push(o)
        while (i > 0 && group[i - 1].x > o.x) { group[i] = group[i - 1]; i-- }
        group[i] = o
      }
      const n = group.length
      for (let i = 0; i < n; i++) {
        const m = this.minds.get(group[i])!
        if (n === 1) m.lane = m.temper.flank > 0.45 ? (dark || m.temper.side) * AI.lane : clamp(group[i].x, -AI.lane, AI.lane)
        else m.lane = -AI.lane + (2 * AI.lane * i) / (n - 1)
      }
    }

    const ring = AI.ring + (this.lull > 0 ? 0.8 : 0)
    for (const o of this.zombies) {
      const m = this.minds.get(o)!
      if (m.intent !== 'hunt' || !m.steer || o.mode === 'waiting' || o.mode === 'dead') continue
      const d = m.distance
      if (m.token && d < AI.release + AI.spread) {
        // Its turn. Straight in if the way is clear, else round to a free side.
        const way = this.opening(o, s)
        if (Number.isNaN(way)) m.token = false
        else if (way !== Math.atan2(o.x - s.x, o.z - s.z) && d < AI.release + 1) {
          m.holding = false
          m.goalX = inX(s.x + Math.sin(way) * AI.slot)
          m.goalZ = inZ(s.z + Math.cos(way) * AI.slot)
          m.lookX = s.x
          m.lookZ = s.z
          m.gait = 'base'
          continue
        } else if (d < AI.release) {
          // Close and clear: zombieBrain's lunge and claws from here.
          m.steer = false
          m.holding = false
          continue
        }
      }
      const w = ease(d, AI.release, AI.release + AI.spread)
      // A runner pulls up late, so it starts holding further out.
      if (m.token || d > ring + 0.8 + 0.35 * o.speed) {
        m.holding = false
        // Into its lane early, then down it: a point a couple of metres ahead
        // in the lane, never past the player. The lane closes on the player
        // over the last few metres.
        const near = s.z + m.side * 0.9 * w, ahead = o.z - m.side * Math.min(AI.lookahead, Math.max(0.5, d - 0.5))
        m.goalX = inX(s.x + (m.lane - s.x) * w)
        m.goalZ = inZ(m.side > 0 ? Math.max(ahead, near) : Math.min(ahead, near))
        m.gait = 'base'
        continue
      }
      this.hold(m, o, s, ring, dt)
    }
  }

  /** The bearing from the player to come in on: this zombie's own if no one
   * at the player is in the way, else the free one nearest it that is still
   * inside the hall. NaN if there is no room at all. */
  private opening(o: Zombie, s: Senses): number {
    const mine = Math.atan2(o.x - s.x, o.z - s.z)
    if (this.free(o, s, mine)) return mine
    let best = NaN, turn = Infinity
    for (const other of this.zombies) {
      if (other === o || other.mode === 'dead' || other.mode === 'waiting') continue
      if (Math.hypot(other.x - s.x, other.z - s.z) > AI.crowd) continue
      const at = Math.atan2(other.x - s.x, other.z - s.z)
      for (let sign = -1; sign <= 1; sign += 2) {
        const way = wrap(at + sign * (AI.elbow + 0.05))
        const x = s.x + Math.sin(way) * AI.slot, z = s.z + Math.cos(way) * AI.slot
        if (Math.abs(x) > HALL.x - 0.05 || z < HALL.far + 0.05 || z > HALL.near - 0.05) continue
        const off = Math.abs(wrap(way - mine))
        if (off < turn && this.free(o, s, way)) { best = way; turn = off }
      }
    }
    return best
  }

  private free(o: Zombie, s: Senses, way: number): boolean {
    for (const other of this.zombies) {
      if (other === o || other.mode === 'dead' || other.mode === 'waiting') continue
      if (Math.hypot(other.x - s.x, other.z - s.z) > AI.crowd) continue
      if (Math.abs(wrap(Math.atan2(other.x - s.x, other.z - s.z) - way)) < AI.elbow) return false
    }
    return true
  }

  /** Waits its turn on the ring: sidesteps, stands, sways, then loses patience. */
  private hold(m: Mind, o: Zombie, s: Senses, ring: number, dt: number) {
    if (!m.holding) {
      // Pulls up where it is.
      m.holding = true
      m.holdFor = 0
      m.dwell = 0.3 + 0.5 * m.random()
      m.leg = 0
      m.goalX = o.x
      m.goalZ = o.z
    }
    m.holdFor += dt
    if (m.holdFor > m.temper.impatience * (this.lull > 0 ? 1.8 : 1)) {
      m.surge = 1.8
      m.holding = false
      return
    }
    m.lookX = s.x
    m.lookZ = s.z
    if (m.dwell > 0) {
      m.dwell -= dt
      m.gait = 'pause'
      if (m.dwell <= 0) {
        // A sidestep a little round the player, at about the same distance:
        // one that has come in close looms there rather than turning its back.
        const from = Math.atan2(o.x - s.x, o.z - s.z) + (m.random() < 0.5 ? -1 : 1) * (0.25 + 0.3 * m.random())
        const at = clamp(m.distance, ZOMBIE.reach + 0.4, ring)
        m.goalX = inX(s.x + Math.sin(from) * at)
        m.goalZ = inZ(s.z + Math.cos(from) * at)
        m.leg = 1.6
      }
      return
    }
    m.gait = 'walk'
    m.pace = 0.6
    m.leg -= dt
    if (m.leg <= 0 || Math.hypot(m.goalX - o.x, m.goalZ - o.z) < 0.35) m.dwell = 0.6 + 0.9 * m.random()
  }

  /** What each one is up to, for a debug overlay or a test. Allocates. */
  snapshot() {
    return this.zombies.map(o => {
      const m = this.minds.get(o)!
      return {
        mode: o.mode, intent: m.intent, gait: m.gait, token: m.token, holding: m.holding,
        x: +o.x.toFixed(2), z: +o.z.toFixed(2), awareness: +m.awareness.toFixed(2), lane: +m.lane.toFixed(2),
      }
    })
  }
}
